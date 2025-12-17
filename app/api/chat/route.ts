import { auth } from "@clerk/nextjs/server";
import { createTextStreamResponse, type TextUIPart, type UIMessage } from "ai";
import { createShoppingAgent } from "@/lib/ai/shopping-agent";

// Type for tool invocation parts (simplified for our use case)
interface ToolInvocationPart {
  type: string;
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
}

function extractToolParts(parts: UIMessage["parts"]): ToolInvocationPart[] {
  if (!parts) return [];

  const toolParts: ToolInvocationPart[] = [];

  for (const part of parts) {
    // Check if this looks like a tool invocation part
    if (
      typeof part === "object" &&
      part !== null &&
      "type" in part &&
      typeof part.type === "string" &&
      part.type.startsWith("tool-") &&
      "toolCallId" in part
    ) {
      const toolPart = part as unknown as ToolInvocationPart;
      toolParts.push({
        type: toolPart.type,
        toolCallId: toolPart.toolCallId,
        state: toolPart.state,
        input: toolPart.input,
        output: toolPart.output,
      });
    }
  }

  return toolParts;
}

export async function POST(request: Request) {
  try {
    const { messages }: { messages: UIMessage[] } = await request.json();

    // Get the user's session - userId will be null if not authenticated
    const { userId } = await auth();

    // Create agent with user context (orders tool only available if authenticated)
    const agent = createShoppingAgent({ userId });

    // Convert UIMessages to core messages for streamText
    const coreMessages = messages.map((msg) => {
      // Extract text content from parts
      const textParts =
        msg.parts?.filter((p): p is TextUIPart => p.type === "text") ?? [];
      const text = textParts.map((p) => p.text).join("\n");

      // Extract tool invocations from parts
      const toolParts = extractToolParts(msg.parts);

      if (msg.role === "user") {
        return {
          role: "user" as const,
          content: text,
        };
      }

      if (msg.role === "assistant") {
        // Build assistant message
        const result: {
          role: "assistant";
          content: string;
          toolCalls?: Array<{
            toolCallId: string;
            toolName: string;
            args: unknown;
          }>;
          toolResults?: Array<{
            toolCallId: string;
            toolName: string;
            result: unknown;
          }>;
        } = {
          role: "assistant",
          content: text,
        };

        // Add tool calls if present
        if (toolParts.length > 0) {
          result.toolCalls = toolParts.map((tc) => ({
            toolCallId: tc.toolCallId,
            toolName: tc.type.replace("tool-", ""),
            args: tc.input,
          }));
        }

        // Add tool results if present (state includes result)
        const completedTools = toolParts.filter(
          (tc) => tc.state === "output-available" && tc.output !== undefined,
        );

        if (completedTools.length > 0) {
          result.toolResults = completedTools.map((tc) => ({
            toolCallId: tc.toolCallId,
            toolName: tc.type.replace("tool-", ""),
            result: tc.output,
          }));
        }

        return result;
      }

      return {
        role: msg.role as "system",
        content: text,
      };
    });

    // Stream the agent's response
    const stream = await agent.doStream({ messages: coreMessages });

    return createTextStreamResponse({
      textStream: stream.textStream,
    });
  } catch (error) {
    console.error("Chat API error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to process chat request" }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
}
