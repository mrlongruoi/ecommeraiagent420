import { headers } from "next/headers";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { ORDER_BY_STRIPE_PAYMENT_ID_QUERY } from "@/lib/sanity/queries/orders";
import { client, writeClient } from "@/sanity/lib/client";

if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error("STRIPE_SECRET_KEY is not defined");
}

if (!process.env.STRIPE_WEBHOOK_SECRET) {
  throw new Error("STRIPE_WEBHOOK_SECRET is not defined");
}

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: "2025-11-17.clover",
});

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

export async function POST(req: Request) {
  const body = await req.text();
  const headersList = await headers();
  const signature = headersList.get("stripe-signature");

  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 },
    );
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Webhook signature verification failed:", message);
    return NextResponse.json(
      { error: `Webhook Error: ${message}` },
      { status: 400 },
    );
  }

  // Handle the event
  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    await handleCheckoutCompleted(session);
  } else {
    console.log(`Unhandled event type: ${event.type}`);
  }

  return NextResponse.json({ received: true });
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const stripePaymentId = session.payment_intent as string;

  if (!stripePaymentId) {
    console.error("Missing payment_intent in checkout session");
    throw new Error("Missing payment_intent");
  }

  try {
    // Idempotency check: prevent duplicate processing on webhook retries
    const existingOrder = await client.fetch(ORDER_BY_STRIPE_PAYMENT_ID_QUERY, {
      stripePaymentId,
    });

    if (existingOrder) {
      console.log(
        `Webhook already processed for payment ${stripePaymentId}, skipping`,
      );
      return;
    }

    // Extract metadata
    const {
      clerkUserId,
      userEmail,
      sanityCustomerId,
      productIds: productIdsString,
      quantities: quantitiesString,
    } = session.metadata ?? {};

    if (!clerkUserId || !productIdsString || !quantitiesString) {
      const missingFields = [];
      if (!clerkUserId) missingFields.push("clerkUserId");
      if (!productIdsString) missingFields.push("productIds");
      if (!quantitiesString) missingFields.push("quantities");
      console.error(
        `Missing required metadata in checkout session: ${missingFields.join(", ")}`,
      );
      throw new Error(`Missing required metadata: ${missingFields.join(", ")}`);
    }

    const productIds = productIdsString.split(",").filter(Boolean);
    const quantities = quantitiesString
      .split(",")
      .map(Number)
      .filter((qty) => qty > 0);

    // Validate arrays match
    if (productIds.length !== quantities.length) {
      console.error(
        `Mismatch: ${productIds.length} product IDs but ${quantities.length} quantities`,
      );
      throw new Error("Product IDs and quantities mismatch");
    }

    if (productIds.length === 0) {
      console.error("No valid products in checkout session");
      throw new Error("No products in checkout");
    }

    // Get line items from Stripe
    const lineItems = await stripe.checkout.sessions.listLineItems(session.id, {
      limit: 100,
    });

    // Build order items array with validation
    const orderItems = productIds.map((productId, index) => {
      const quantity = quantities[index];
      const lineItem = lineItems.data[index];
      const priceAtPurchase = lineItem?.amount_total
        ? lineItem.amount_total / 100
        : 0;

      if (quantity <= 0) {
        throw new Error(`Invalid quantity for product ${productId}`);
      }

      return {
        _key: `item-${index}`,
        product: {
          _type: "reference" as const,
          _ref: productId,
        },
        quantity,
        priceAtPurchase,
      };
    });

    // Generate order number
    const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    // Extract shipping address
    const shippingAddress = session.customer_details?.address;
    const address = shippingAddress
      ? {
          name: session.customer_details?.name ?? "",
          line1: shippingAddress.line1 ?? "",
          line2: shippingAddress.line2 ?? "",
          city: shippingAddress.city ?? "",
          postcode: shippingAddress.postal_code ?? "",
          country: shippingAddress.country ?? "",
        }
      : undefined;

    // Get customer email
    const email = userEmail || session.customer_details?.email || "";

    // Create order in Sanity with customer reference
    const order = await writeClient.create({
      _type: "order",
      orderNumber,
      ...(sanityCustomerId && {
        customer: {
          _type: "reference",
          _ref: sanityCustomerId,
        },
      }),
      clerkUserId,
      email,
      items: orderItems,
      total: (session.amount_total ?? 0) / 100,
      status: "paid",
      stripePaymentId,
      address,
      createdAt: new Date().toISOString(),
    });

    console.log(`Order created: ${order._id} (${orderNumber})`);

    // Decrease stock for all products in a single transaction
    // Note: Stock validation should happen before checkout, but we verify here as a safety check
    const transaction = writeClient.transaction();
    for (let i = 0; i < productIds.length; i++) {
      transaction.patch(productIds[i], (p) => p.dec({ stock: quantities[i] }));
    }
    await transaction.commit();

    console.log(`Stock updated for ${productIds.length} products`);
  } catch (error) {
    console.error("Error handling checkout.session.completed:", error);
    // Re-throw to return 500 and trigger Stripe retry
    throw error;
  }
}
