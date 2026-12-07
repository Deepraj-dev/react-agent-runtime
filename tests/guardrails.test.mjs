import { createToolGuardrails } from "@react-agent-runtime/guardrails";
import { createToolRegistry, defineTool } from "@react-agent-runtime/tools";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const invocation = { actorId: "author", runId: "run-1" };
const input = { title: "Private draft" };

function setup(options = {}, effect = "state-changing") {
  const execute = vi.fn(({ title }) => title);
  const guardrails = createToolGuardrails({
    authorize: () => true,
    requiresApproval: ({ input }) => input.title !== "Routine draft",
    canReview: (reviewer, proposal) =>
      reviewer === "reviewer" && proposal.actorId === invocation.actorId,
    ...options,
  });
  const tools = createToolRegistry(
    {
      saveDraft: defineTool({
        description: "Save a local document draft.",
        input: z.object({ title: z.string().min(1) }),
        output: z.string(),
        effect,
        execute,
      }),
    },
    guardrails.registryOptions,
  );
  return { guardrails, execute, tools };
}

async function nextApproval(guardrails) {
  await vi.waitFor(() => {
    expect(guardrails.listPending("reviewer")).toHaveLength(1);
  });
  return guardrails.listPending("reviewer")[0];
}

afterEach(() => vi.useRealTimers());

describe("tool guardrails", () => {
  it("denies inputs whose structured clones retain shared memory", async () => {
    const authorize = vi.fn(() => true);
    const { guardrails } = setup({ authorize, requiresApproval: () => false });
    const execute = vi.fn(() => "saved");
    const shared = new globalThis.SharedArrayBuffer(1);
    const tools = createToolRegistry(
      {
        saveDraft: defineTool({
          description: "Save a draft.",
          input: z.string().transform(() => ({
            nested: new Map([["draft", new Uint8Array(shared)]]),
          })),
          output: z.string(),
          effect: "state-changing",
          execute,
        }),
      },
      guardrails.registryOptions,
    );

    await expect(
      tools.execute("saveDraft", "draft", invocation),
    ).rejects.toMatchObject({
      code: "permission-denied",
    });
    expect(authorize).not.toHaveBeenCalled();
    expect(guardrails.listPending("reviewer")).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
  });

  it("blocks execution, restricts proposal access, and applies a single decision to the reviewed input", async () => {
    const { guardrails, execute, tools } = setup({
      authorize: ({ input }) => {
        input.title = "Policy mutation";
        return true;
      },
    });
    const pending = tools.execute("saveDraft", input, invocation);
    const request = await nextApproval(guardrails);
    expect(execute).not.toHaveBeenCalled();
    expect(guardrails.listPending("author")).toEqual([]);
    expect(guardrails.readProposal("author", request.id)).toBeUndefined();
    expect(guardrails.decide("author", request.id, "approved")).toBe(false);
    expect(guardrails.decide("reviewer", request.id, "unknown")).toBe(false);

    const proposal = guardrails.readProposal("reviewer", request.id);
    expect(proposal.input).toEqual(input);
    proposal.input.title = "Review mutation";
    expect(guardrails.readProposal("reviewer", request.id).input).toEqual(
      input,
    );
    expect(guardrails.decide("reviewer", request.id, "approved")).toBe(true);
    expect(guardrails.decide("reviewer", request.id, "approved")).toBe(false);
    await expect(pending).resolves.toBe("Private draft");
    expect(execute).toHaveBeenCalledTimes(1);
    const history = guardrails.history();
    expect(history.map(({ type }) => type)).toEqual([
      "tool.trace",
      "approval.requested",
      "approval.settled",
      "tool.trace",
    ]);
    expect(JSON.stringify(history)).not.toContain("Private draft");
  });

  it("rechecks authorization after review and refuses to run if access was revoked", async () => {
    let allowed = true;
    const { guardrails, tools, execute } = setup({ authorize: () => allowed });
    const result = tools.execute("saveDraft", input, invocation);
    const denied = expect(result).rejects.toMatchObject({
      code: "approval-required",
    });
    const request = await nextApproval(guardrails);
    allowed = false;
    expect(guardrails.decide("reviewer", request.id, "approved")).toBe(true);
    await denied;
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(["rejected", "changes-requested"])(
    "stops a %s call without giving the next call approval",
    async (decision) => {
      const { guardrails, tools, execute } = setup();
      const first = expect(
        tools.execute("saveDraft", input, invocation),
      ).rejects.toMatchObject({ code: "approval-required" });
      const original = await nextApproval(guardrails);
      expect(guardrails.decide("reviewer", original.id, decision)).toBe(true);
      await first;
      expect(execute).not.toHaveBeenCalled();
      const revised = tools.execute(
        "saveDraft",
        { title: "Revised draft" },
        invocation,
      );
      const replacement = await nextApproval(guardrails);
      expect(replacement.id).not.toBe(original.id);
      expect(execute).not.toHaveBeenCalled();
      guardrails.decide("reviewer", replacement.id, "approved");
      await expect(revised).resolves.toBe("Revised draft");
    },
  );

  it("expires or cancels a pending request and rejects late approvals", async () => {
    vi.useFakeTimers();
    const { guardrails, tools, execute } = setup({ ttlMs: 100 });
    const expired = expect(
      tools.execute("saveDraft", input, invocation),
    ).rejects.toMatchObject({ code: "approval-required" });
    await vi.advanceTimersByTimeAsync(0);
    const [first] = guardrails.listPending("reviewer");
    await vi.advanceTimersByTimeAsync(100);
    await expired;
    expect(guardrails.decide("reviewer", first.id, "approved")).toBe(false);

    const controller = new globalThis.AbortController();
    const cancelled = expect(
      tools.execute("saveDraft", input, {
        ...invocation,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: "cancelled" });
    await vi.advanceTimersByTimeAsync(0);
    const [second] = guardrails.listPending("reviewer");
    controller.abort();
    await cancelled;
    expect(guardrails.decide("reviewer", second.id, "approved")).toBe(false);
    expect(guardrails.listPending("reviewer")).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
    expect(
      guardrails.history().flatMap((event) => event.outcome ?? []),
    ).toEqual(["expired", "cancelled"]);
  });

  it("preserves mandatory approval and fails closed when the risk policy throws", async () => {
    const mandatory = setup({ requiresApproval: () => false }, "destructive");
    const result = mandatory.tools.execute("saveDraft", input, invocation);
    const request = await nextApproval(mandatory.guardrails);
    expect(mandatory.execute).not.toHaveBeenCalled();
    mandatory.guardrails.decide("reviewer", request.id, "approved");
    await expect(result).resolves.toBe("Private draft");

    const { tools, execute, guardrails } = setup({
      requiresApproval: () => {
        throw new Error("internal");
      },
    });
    await expect(
      tools.execute("saveDraft", input, invocation),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(execute).not.toHaveBeenCalled();
    expect(guardrails.listPending("reviewer")).toEqual([]);
  });

  it("does not enqueue a call cancelled while reclaiming expired approval slots", async () => {
    vi.useFakeTimers();
    const controller = new globalThis.AbortController();
    const { guardrails, tools, execute } = setup({
      maxPending: 1,
      ttlMs: 100,
      onAudit(event) {
        if (event.type === "approval.settled" && event.outcome === "expired")
          controller.abort();
      },
    });
    const expired = expect(
      tools.execute("saveDraft", input, invocation),
    ).rejects.toMatchObject({ code: "approval-required" });
    await vi.advanceTimersByTimeAsync(0);
    expect(guardrails.listPending("reviewer")).toHaveLength(1);
    vi.setSystemTime(Date.now() + 100);
    await expect(
      tools.execute("saveDraft", input, {
        ...invocation,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: "cancelled" });
    await expired;
    expect(
      guardrails
        .history()
        .filter((event) => event.type === "approval.requested"),
    ).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(execute).not.toHaveBeenCalled();
  });

  it("bounds pending requests and audit history while allowing low-risk calls", async () => {
    const { guardrails, tools, execute } = setup({
      maxPending: 1,
      maxAuditEntries: 3,
      onAudit: async () => {
        throw new Error("observer failure");
      },
    });
    const result = tools.execute("saveDraft", input, invocation);
    const request = await nextApproval(guardrails);
    await expect(
      tools.execute("saveDraft", input, invocation),
    ).rejects.toMatchObject({ code: "approval-required" });
    await expect(
      tools.execute("saveDraft", { title: "Routine draft" }, invocation),
    ).resolves.toBe("Routine draft");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(guardrails.decide("reviewer", request.id, "approved")).toBe(true);
    await expect(result).resolves.toBe("Private draft");
    expect(guardrails.history()).toHaveLength(3);
  });
});
