import type { UIMessageChunk } from "ai";

/* eslint-disable @typescript-eslint/no-explicit-any -- test helper returns loosely typed data parts */

/** Test helper: reads an AI SDK UI message stream (SSE) response into text and data parts. */
export async function readChat(response: Response) {
  const chunks: UIMessageChunk[] = [];
  for (const block of (await response.text()).split("\n\n")) {
    const line = block.trim();
    if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
    chunks.push(JSON.parse(line.slice(6)));
  }
  let text = "";
  const data: Record<string, unknown> = {};
  for (const chunk of chunks) {
    if (chunk.type === "text-delta") text += chunk.delta;
    else if (chunk.type.startsWith("data-")) data[chunk.type.slice(5)] = (chunk as {data: unknown}).data;
  }
  const replace = data.replace as {text: string} | undefined;
  return {chunks, text: replace?.text ?? text, streamed: text, data: data as Record<string, any>, types: chunks.map(chunk => chunk.type)};
}

export function chunkStream(chunks: UIMessageChunk[]) {
  return new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

export function textChunks(...deltas: string[]): UIMessageChunk[] {
  return [
    {type: "text-start", id: "t"},
    ...deltas.map(delta => ({type: "text-delta", id: "t", delta}) as UIMessageChunk),
    {type: "text-end", id: "t"},
  ];
}
