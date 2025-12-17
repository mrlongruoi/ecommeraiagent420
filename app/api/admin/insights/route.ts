import { gateway, generateText } from "ai";
import {
  ORDER_STATUS_DISTRIBUTION_QUERY,
  ORDERS_LAST_7_DAYS_QUERY,
  PRODUCTS_INVENTORY_QUERY,
  REVENUE_BY_PERIOD_QUERY,
  TOP_SELLING_PRODUCTS_QUERY,
  UNFULFILLED_ORDERS_QUERY,
} from "@/lib/sanity/queries/stats";
import { client } from "@/sanity/lib/client";

interface OrderItem {
  quantity: number;
  priceAtPurchase: number;
  productName: string;
  productId: string;
}

interface Order {
  _id: string;
  orderNumber: string;
  total: number;
  status: string;
  createdAt: string;
  itemCount: number;
  items: OrderItem[];
}

interface StatusDistribution {
  paid: number;
  shipped: number;
  delivered: number;
  cancelled: number;
}

interface ProductSale {
  productId: string;
  productName: string;
  productPrice: number;
  quantity: number;
}

interface Product {
  _id: string;
  name: string;
  price: number;
  stock: number;
  category: string;
}

interface UnfulfilledOrder {
  _id: string;
  orderNumber: string;
  total: number;
  createdAt: string;
  email: string;
  itemCount: number;
}

interface RevenuePeriod {
  currentPeriod: number;
  previousPeriod: number;
  currentOrderCount: number;
  previousOrderCount: number;
}

interface Insights {
  salesTrends: {
    summary: string;
    highlights: string[];
    trend: "up" | "down" | "stable";
  };
  inventory: {
    summary: string;
    alerts: string[];
    recommendations: string[];
  };
  actionItems: {
    urgent: string[];
    recommended: string[];
    opportunities: string[];
  };
}

// Helper function to calculate revenue change
function calculateRevenueChange(
  currentRevenue: number,
  previousRevenue: number,
): number {
  if (previousRevenue > 0) {
    return ((currentRevenue - previousRevenue) / previousRevenue) * 100;
  }
  if (currentRevenue > 0) {
    return 100;
  }
  return 0;
}

// Helper function to determine trend
function determineTrend(revenueChange: number): "up" | "down" | "stable" {
  if (revenueChange > 5) return "up";
  if (revenueChange < -5) return "down";
  return "stable";
}

// Helper function to parse AI insights with fallback
interface ParseAIInsightsParams {
  text: string;
  currentRevenue: number;
  previousRevenue: number;
  revenueChange: number;
  revenuePeriod: RevenuePeriod;
  avgOrderValue: number;
  topProducts: Array<{ name: string; totalQuantity: number; revenue: number }>;
  needsRestock: Product[];
  slowMoving: Product[];
  unfulfilledOrders: UnfulfilledOrder[];
}

function parseAIInsights(params: ParseAIInsightsParams): Insights {
  const {
    text,
    currentRevenue,
    revenueChange,
    revenuePeriod,
    avgOrderValue,
    topProducts,
    needsRestock,
    slowMoving,
    unfulfilledOrders,
  } = params;
  try {
    // Extract JSON from the response using RegExp.exec()
    const jsonRegex = /\{[\s\S]*\}/;
    const jsonMatch = jsonRegex.exec(text);

    if (jsonMatch?.[0]) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error("No JSON found in response");
  } catch {
    // Fallback insights if parsing fails
    const revenueChangeSign = revenueChange > 0 ? "+" : "";
    const topSeller = topProducts[0]?.name || "No sales data yet";
    const urgentActions =
      unfulfilledOrders.length > 0
        ? [`Ship ${unfulfilledOrders.length} pending orders`]
        : ["All orders fulfilled!"];

    return {
      salesTrends: {
        summary: `Revenue this week: £${currentRevenue.toFixed(2)} (${revenueChangeSign}${revenueChange.toFixed(1)}% vs last week)`,
        highlights: [
          `${revenuePeriod.currentOrderCount || 0} orders this week`,
          `Average order value: £${avgOrderValue.toFixed(2)}`,
          `Top seller: ${topSeller}`,
        ],
        trend: determineTrend(revenueChange),
      },
      inventory: {
        summary: `${needsRestock.length} products need restocking. ${slowMoving.length} products have no recent sales.`,
        alerts: needsRestock
          .slice(0, 2)
          .map((p) => `${p.name} has only ${p.stock} left`),
        recommendations: [
          "Review low stock items before the weekend",
          "Consider promotions for slow-moving inventory",
        ],
      },
      actionItems: {
        urgent: urgentActions,
        recommended: ["Review inventory levels", "Check product listings"],
        opportunities: ["Featured products drive more sales"],
      },
    };
  }
}

// Helper function to aggregate product sales
function aggregateProductSales(
  productSales: ProductSale[],
): Map<string, { name: string; totalQuantity: number; revenue: number }> {
  const productSalesMap = new Map<
    string,
    { name: string; totalQuantity: number; revenue: number }
  >();

  for (const sale of productSales) {
    if (!sale.productId) continue;
    const existing = productSalesMap.get(sale.productId);
    if (existing) {
      existing.totalQuantity += sale.quantity;
      existing.revenue += sale.quantity * (sale.productPrice || 0);
    } else {
      productSalesMap.set(sale.productId, {
        name: sale.productName || "Unknown",
        totalQuantity: sale.quantity,
        revenue: sale.quantity * (sale.productPrice || 0),
      });
    }
  }

  return productSalesMap;
}

// Helper function to find products needing restock
function findProductsNeedingRestock(
  productsInventory: Product[],
  productSalesById: Map<string, number>,
): Product[] {
  return productsInventory
    .filter((p) => {
      const salesQty = productSalesById.get(p._id) || 0;
      return p.stock <= 5 && salesQty > 0;
    })
    .sort((a, b) => a.stock - b.stock)
    .slice(0, 5);
}

// Helper function to find slow moving inventory
function findSlowMovingInventory(
  productsInventory: Product[],
  productSalesById: Map<string, number>,
): Product[] {
  return productsInventory
    .filter((p) => {
      const salesQty = productSalesById.get(p._id) || 0;
      return p.stock > 10 && salesQty === 0;
    })
    .slice(0, 5);
}

export async function GET() {
  try {
    // Calculate date ranges
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    // Fetch all analytics data in parallel
    const [
      recentOrders,
      statusDistribution,
      productSales,
      productsInventory,
      unfulfilledOrders,
      revenuePeriod,
    ] = await Promise.all([
      client.fetch<Order[]>(ORDERS_LAST_7_DAYS_QUERY, {
        startDate: sevenDaysAgo.toISOString(),
      }),
      client.fetch<StatusDistribution>(ORDER_STATUS_DISTRIBUTION_QUERY),
      client.fetch<ProductSale[]>(TOP_SELLING_PRODUCTS_QUERY),
      client.fetch<Product[]>(PRODUCTS_INVENTORY_QUERY),
      client.fetch<UnfulfilledOrder[]>(UNFULFILLED_ORDERS_QUERY),
      client.fetch<RevenuePeriod>(REVENUE_BY_PERIOD_QUERY, {
        currentStart: sevenDaysAgo.toISOString(),
        previousStart: fourteenDaysAgo.toISOString(),
      }),
    ]);

    // Aggregate top selling products
    const productSalesMap = aggregateProductSales(productSales);

    const topProducts = Array.from(productSalesMap.entries())
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => b.totalQuantity - a.totalQuantity)
      .slice(0, 5);

    // Find products needing restock (low stock but high sales)
    const productSalesById = new Map(
      Array.from(productSalesMap.entries()).map(([id, data]) => [
        id,
        data.totalQuantity,
      ]),
    );

    const needsRestock = findProductsNeedingRestock(
      productsInventory,
      productSalesById,
    );

    // Slow moving inventory (in stock but no sales)
    const slowMoving = findSlowMovingInventory(
      productsInventory,
      productSalesById,
    );

    // Helper to calculate days since order
    const getDaysSinceOrder = (createdAt: string) => {
      const orderDate = new Date(createdAt);
      const diffTime = now.getTime() - orderDate.getTime();
      return Math.floor(diffTime / (1000 * 60 * 60 * 24));
    };

    // Calculate metrics
    const currentRevenue = revenuePeriod.currentPeriod || 0;
    const previousRevenue = revenuePeriod.previousPeriod || 0;
    const revenueChange = calculateRevenueChange(
      currentRevenue,
      previousRevenue,
    );

    const avgOrderValue =
      recentOrders.length > 0
        ? recentOrders.reduce((sum, o) => sum + (o.total || 0), 0) /
          recentOrders.length
        : 0;

    // Prepare data summary for AI
    const dataSummary = {
      salesTrends: {
        currentWeekRevenue: currentRevenue,
        previousWeekRevenue: previousRevenue,
        revenueChangePercent: revenueChange.toFixed(1),
        currentWeekOrders: revenuePeriod.currentOrderCount || 0,
        previousWeekOrders: revenuePeriod.previousOrderCount || 0,
        avgOrderValue: avgOrderValue.toFixed(2),
        topProducts: topProducts.map((p) => ({
          name: p.name,
          unitsSold: p.totalQuantity,
          revenue: p.revenue.toFixed(2),
        })),
      },
      inventory: {
        needsRestock: needsRestock.map((p) => ({
          name: p.name,
          stock: p.stock,
          category: p.category,
        })),
        slowMoving: slowMoving.map((p) => ({
          name: p.name,
          stock: p.stock,
          category: p.category,
        })),
        totalProducts: productsInventory.length,
        lowStockCount: productsInventory.filter((p) => p.stock <= 5).length,
      },
      operations: {
        statusDistribution,
        unfulfilledOrders: unfulfilledOrders.map((o) => ({
          orderNumber: o.orderNumber,
          total: o.total,
          daysSinceOrder: getDaysSinceOrder(o.createdAt),
          itemCount: o.itemCount,
        })),
        urgentOrders: unfulfilledOrders.filter(
          (o) => getDaysSinceOrder(o.createdAt) > 2,
        ).length,
      },
    };

    // Generate AI insights
    const { text } = await generateText({
      model: gateway("anthropic/claude-sonnet-4"),
      system: `You are an expert e-commerce analytics assistant. Analyze the provided store data and generate actionable insights for the store admin.

Your response must be valid JSON with this exact structure:
{
  "salesTrends": {
    "summary": "2-3 sentence summary of sales performance",
    "highlights": ["highlight 1", "highlight 2", "highlight 3"],
    "trend": "up" | "down" | "stable"
  },
  "inventory": {
    "summary": "2-3 sentence summary of inventory status",
    "alerts": ["alert 1", "alert 2"],
    "recommendations": ["recommendation 1", "recommendation 2"]
  },
  "actionItems": {
    "urgent": ["urgent action 1", "urgent action 2"],
    "recommended": ["recommended action 1", "recommended action 2"],
    "opportunities": ["opportunity 1", "opportunity 2"]
  }
}

Guidelines:
- Be specific with numbers and product names
- Prioritize actionable insights
- Keep highlights, alerts, and recommendations concise (under 100 characters each)
- Focus on what the admin can do TODAY
- Use £ for currency`,
      prompt: `Analyze this e-commerce store data and provide insights:

${JSON.stringify(dataSummary, null, 2)}

Generate insights in the required JSON format.`,
    });

    // Parse AI response
    const insights = parseAIInsights({
      text,
      currentRevenue,
      previousRevenue,
      revenueChange,
      revenuePeriod,
      avgOrderValue,
      topProducts,
      needsRestock,
      slowMoving,
      unfulfilledOrders,
    });

    return Response.json({
      success: true,
      insights,
      rawMetrics: {
        currentRevenue,
        previousRevenue,
        revenueChange: revenueChange.toFixed(1),
        orderCount: revenuePeriod.currentOrderCount || 0,
        avgOrderValue: avgOrderValue.toFixed(2),
        unfulfilledCount: unfulfilledOrders.length,
        lowStockCount: productsInventory.filter((p) => p.stock <= 5).length,
      },
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Failed to generate insights:", error);
    return Response.json(
      {
        success: false,
        error: "Failed to generate insights",
      },
      { status: 500 },
    );
  }
}
