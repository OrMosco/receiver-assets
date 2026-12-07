export class ChatRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function chatFetch(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, init);
  if (response.ok) return response;
  let message = "לא הצלחנו לקבל תשובה כרגע.";
  try {
    const body = await response.json();
    if (typeof body?.error === "string") message = body.error;
  } catch {
    // Keep the generic message.
  }
  throw new ChatRequestError(message, response.status);
}
