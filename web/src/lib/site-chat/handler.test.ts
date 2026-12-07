import test from "node:test";
import assert from "node:assert/strict";
import { readChat, chunkStream, textChunks } from "@/lib/property-agent/test-stream";
import { siteChat, type SiteChatServices } from "@/lib/site-chat/handler";
import { appraisal, listing, now, workspaceOf } from "@/lib/site-chat/test-fixtures";

const tlv = "תל אביב-יפו";
const open1 = listing({ city: tlv, min_price: 900_000, name: "דירת 3 חדרים בהרצל" });
const open2 = listing({ city: tlv, min_price: 1_500_000 });
const passed = listing({ city: tlv, auction_at: new Date(now - 86_400_000).toISOString(), days_to_auction: -1 });
const haifaPlot = listing({ city: "חיפה", property_type: "plot", min_price: 400_000, rooms: null });
const all = [open1, open2, passed, haifaPlot];
const appraisals = { [open1.id]: appraisal(open1.id, 1_200_000) };

function services(over: Partial<SiteChatServices> = {}): SiteChatServices {
  return {
    enabled: true, modelEnabled: false,
    workspace: () => workspaceOf(all, appraisals),
    authorizeModel: async () => { throw new Error("no paid turn expected"); },
    plan: async () => { throw new Error("no planner call expected"); },
    write: () => { throw new Error("no writer call expected"); },
    loadPropertyContext: async () => { throw new Error("unexpected property context"); },
    writeProperty: () => { throw new Error("unexpected property writer"); },
    reviseProperty: async () => { throw new Error("unexpected property retry"); },
    ...over,
  };
}

function post(text: string, extra: object = {}, history: Array<["user" | "assistant", string]> = [], origin = "https://example.test") {
  return new Request("https://example.test/api/chat", {
    method: "POST", headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ messages: [...history.map(([role, t]) => ({ role, text: t })), { role: "user", text }], ...extra }),
  });
}

test("disabled chat is a 404 and foreign origins are refused", async () => {
  assert.equal((await siteChat(post("היי"), services({ enabled: false }))).status, 404);
  assert.equal((await siteChat(post("היי", {}, [], "https://evil.test"), services())).status, 403);
});

test("greeting gets a warm reply without any model call", async () => {
  const body = await readChat(await siteChat(post("היי"), services()));
  assert.match(body.text, /הסוכן של האתר/);
});

test("identity question explains what the agent can do", async () => {
  const body = await readChat(await siteChat(post("מה אתה יודע לעשות?"), services()));
  assert.match(body.text, /מחיר המינימום/);
  assert.ok(body.data.suggestions.items.length > 0);
});

test("available apartments in Tel Aviv: open deadlines only, and past ones are mentioned", async () => {
  const body = await readChat(await siteChat(post("אילו דירות פנויות יש בת״א?"), services()));
  const ids = body.data.cards.items.map((card: { id: string }) => card.id);
  assert.deepEqual(ids, [open1.id, open2.id]);
  assert.match(body.text, /מצאתי באתר 2 נכסים/);
  assert.match(body.text, /עוד נכס מתאים אחד שמועד הגשת ההצעות שלו כבר עבר/);
  assert.deepEqual(body.data.context.propertyIds, ids);
  // Rich records carry the public contact, never legacy market columns or the receiver id.
  const records = body.data.evidence.refs.map((ref: { text: string }) => ref.text).join(" ");
  assert.match(records, /03-5551234/);
  assert.doesNotMatch(records, /legacy|dk|r1\b/);
});

test("past-deadline question lists only passed listings", async () => {
  const body = await readChat(await siteChat(post("אילו נכסים כבר עבר המועד שלהם?"), services()));
  assert.deepEqual(body.data.cards.items.map((card: { id: string }) => card.id), [passed.id]);
});

test("empty search says what is missing and offers alternatives", async () => {
  const body = await readChat(await siteChat(post("מגרשים בתל אביב"), services()));
  assert.match(body.text, /לא מצאתי/);
  assert.match(body.text, /אפשר להרחיב/);
});

test("price follow-up uses the previous listings: min price vs appraisal, no per-sqm with few peers", async () => {
  const body = await readChat(await siteChat(post("האם המחיר שלהם טוב?", { context: { propertyIds: [open1.id, open2.id] } }), services()));
  assert.match(body.text, /נמוך ב-25% מהשווי \(75% מהשווי\)/);
  assert.match(body.text, /אין באתר מספיק נכסים דומים/);
  assert.match(body.text, /עסקאות באזור/);
  assert.match(body.text, /אין שווי שמאות ציבורי/);
});

test("details follow-up returns the full record of the chosen listing", async () => {
  const body = await readChat(await siteChat(post("מה הטלפון של הראשון?", { context: { propertyIds: [open1.id, open2.id] } }), services()));
  assert.match(body.text, /03-5551234/);
  assert.match(body.text, /משרד כהן/);
  assert.deepEqual(body.data.cards.items.map((card: { id: string }) => card.id), [open1.id]);
});

test("unknown questions with the model off get basic-mode help, not a bare 'לא הבנתי'", async () => {
  const body = await readChat(await siteChat(post("ספר לי בדיחה על שמאים"), services()));
  assert.doesNotMatch(body.text, /לא הבנתי/);
  assert.match(body.text, /בלי מודל שפה/);
  assert.ok(body.data.suggestions.items.length > 0);
});

test("unknown context ids are dropped", async () => {
  const body = await readChat(await siteChat(post("האם המחיר שלהם טוב?", { context: { propertyIds: ["11111111-1111-4111-8111-111111111111"] } }), services()));
  assert.match(body.text, /על איזה נכס/);
});

test("model path: guests are asked to sign in when anonymous use is off", async () => {
  const response = await siteChat(post("ספר לי בדיחה"), services({ modelEnabled: true, authorizeModel: async () => "guest" }));
  assert.equal(response.status, 401);
});

test("model path: writer numbers not in the tool results are replaced", async () => {
  const response = await siteChat(post("איזה נכס הכי מתאים למשפחה?"), services({
    modelEnabled: true,
    authorizeModel: async () => "allowed",
    plan: async (_q, _h, _p, ws, out) => { (await import("@/lib/site-chat/workspace")).runSearch(ws, out, { cities: [tlv] }); return { replyKind: null, usd: 0 }; },
    write: () => chunkStream(textChunks("הכי מתאים הוא הנכס שמחירו ₪777,000 [E1].")),
  }));
  const body = await readChat(response);
  assert.ok(body.data.replace, "validation should swap the text");
  assert.match(body.text, /מצאתי באתר 2 נכסים/);
});

test("model path: grounded free-form prose passes", async () => {
  const body = await readChat(await siteChat(post("איזה נכס הכי זול שם?", {}, [["user", "דירות בתל אביב"]]), services({
    modelEnabled: true,
    authorizeModel: async () => "allowed",
    plan: async (_q, _h, _p, ws, out) => { (await import("@/lib/site-chat/workspace")).runSearch(ws, out, { cities: [tlv], sort: "price_asc" }); return { replyKind: null, usd: 0 }; },
    write: () => chunkStream(textChunks("הזול מבין השניים הוא דירת 3 חדרים בהרצל [E3]. יש באתר 2 נכסים כאלה [E1].")),
  })));
  assert.equal(body.data.replace, undefined);
});

test("model path: transient status parts precede the cards and text, and are never stored shapes", async () => {
  const body = await readChat(await siteChat(post("איזה נכס הכי מתאים למשפחה?"), services({
    modelEnabled: true,
    authorizeModel: async () => "allowed",
    plan: async (_q, _h, _p, ws, out) => { (await import("@/lib/site-chat/workspace")).runSearch(ws, out, { cities: [tlv] }); return { replyKind: null, usd: 0 }; },
    write: () => chunkStream(textChunks("יש באתר 2 נכסים [E1].")),
  })));
  const statuses = body.chunks.filter((c) => c.type === "data-status") as Array<{ transient?: boolean; data: { key: string; detail?: string } }>;
  assert.deepEqual(statuses.map((s) => s.data.key), ["planning", "searching", "writing"]);
  assert.equal(statuses[1]!.data.detail, tlv);
  assert.ok(statuses.every((s) => s.transient === true));
  const firstText = body.types.indexOf("text-start");
  assert.ok(body.types.lastIndexOf("data-status") < firstText, "statuses end before the text starts");
});

test("rules path emits no status parts", async () => {
  const body = await readChat(await siteChat(post("דירות בתל אביב"), services()));
  assert.ok(!body.types.includes("data-status"));
});

test("planner failure is reported inside the stream as an error chunk", async () => {
  const response = await siteChat(post("ספר לי בדיחה"), services({
    modelEnabled: true,
    authorizeModel: async () => "allowed",
    plan: async () => { throw new Error("boom"); },
  }));
  const body = await readChat(response);
  assert.ok(body.types.includes("error"));
});

test("property starter questions use rules even with the model enabled", async () => {
  const { subjectSuggestions } = await import("@/lib/site-chat/rules");
  for (const question of subjectSuggestions) {
    const answer = await readChat(await siteChat(post(question, { context: { propertyIds: [open1.id] } }), services({ modelEnabled: true })));
    assert.deepEqual(answer.data.context.propertyIds, [open1.id]);
    assert.ok(answer.data.evidence.refs.length);
  }
});

test("a scoped question uses appraisal sections directly and streams the original grounded draft", async () => {
  const text = "השמאות מציינת שטח רשום של 147 מ״ר [E1].";
  const reply = await readChat(await siteChat(post("מה מצב התפוסה?", { context: { propertyIds: [open1.id] } }), services({
    modelEnabled: true,
    authorizeModel: async () => "allowed",
    loadPropertyContext: async id => {
      assert.equal(id, open1.id);
      return { facts: [], chars: 40, tokens: 20, sections: [
        { id: "appraisal", title: "שמאות", chip: "שמאות", text: "שטח רשום 147 מ״ר", source: "שמאות", kind: "fact", tool: "get_appraisal_facts" },
      ] };
    },
    writeProperty: (_question, _history, sections) => {
      assert.equal(sections[0]?.id, "appraisal");
      return chunkStream(textChunks(text));
    },
  })));
  assert.deepEqual(reply.data.context.propertyIds, [open1.id]);
  assert.deepEqual(reply.data.cards.items.map((card: { id: string }) => card.id), [open1.id]);
  assert.equal(reply.data.evidence.refs[0].id, "appraisal");
  assert.equal(reply.data.replace, undefined);
  assert.equal(reply.streamed, text);
  assert.deepEqual(reply.chunks.flatMap(chunk => chunk.type === "data-status" ? [chunk.data] : []), [{ key: "reading_property" }, { key: "writing" }]);
});

test("a property that disappears before context loading clears the conversation subject", async () => {
  const reply = await readChat(await siteChat(post("מה מצב התפוסה?", { context: { propertyIds: [open1.id] } }), services({
    loadPropertyContext: async () => null,
  })));
  assert.equal(reply.text, "הנכס אינו זמין לצפייה.");
  assert.deepEqual(reply.data.context.propertyIds, []);
});

test("a fresh inventory search with one previous listing still returns every match", async () => {
  const reply = await readChat(await siteChat(post("דירות בתל אביב", { context: { propertyIds: [open1.id] } }), services()));
  assert.deepEqual(reply.data.context.propertyIds, [open1.id, open2.id]);
});

test("privacy filter: blocks the user's contact details only, not prices, dates or the agent's own replies", async () => {
  const blocked = services({ modelEnabled: true, authorizeModel: async () => { throw new Error("blocked before access check"); } });
  for (const text of ["תתקשרו אליי 050-1234567", "המייל שלי a.b@example.com", "מה לגבי ת\"ז של הבעלים"]) {
    assert.equal((await siteChat(post(text), blocked)).status, 400, text);
  }
  const reached: string[] = [];
  const passing = services({ modelEnabled: true, authorizeModel: async () => { reached.push("x"); return "guest"; } });
  const cases: Array<[string, Array<["user" | "assistant", string]>]> = [
    ["תראה לי נכס עם תמונה שעבר זמן ההגשה", [["user", "דירות בתל אביב"], ["assistant", "מועד הגשה 07/12/2026, טלפון הכונס 073-7505404"]]],
    ["דירה עד 1500000 שקל", []],
    ["מה קורה אחרי 15/12/2026?", []],
  ];
  for (const [text, history] of cases) {
    assert.notEqual((await siteChat(post(text, {}, history), passing)).status, 400, text);
  }
  assert.equal(reached.length, cases.length);
});
