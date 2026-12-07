# ADR 0011 — Checkpoint explicit workflow transitions

A workflow contains named steps and a step budget. Each step returns the next registered step, a pause with a resume target, or a completed state. Step functions can select a branch, hand work to a core agent, or join parallel tasks. The budget persists across pauses and recovery. Workflow event observers receive execution metadata. They do not receive state or step outputs.

The runner checkpoints the initial state and each successful transition. The in-memory store is suitable for local execution. Durable execution requires a host-supplied store. The runner prevents concurrent execution for the same ID within one runner. Deployments with multiple owners must coordinate run ownership around the checkpoint store. After a failure or cancellation, a host can resume from the last committed transition. Steps that repeat external effects need host-level idempotency. Cancellation propagates through the signal, and a handler needs to cooperate to stop work it already started.

A pause stores its resume step. Host input is passed to the first step on resume. The application owns authorization of resume requests and validation of decisions that can initiate a privileged effect.

The LangGraph adapter accepts a compiled graph and delegates graph semantics to the host's LangGraph SDK instance. Its input mapper can turn a resume value into a LangGraph command, and its output mapper can turn an interrupt into a workflow pause. The adapter scopes a graph checkpoint thread by workflow ID, run ID, and step ID. It follows the documented invoke contract and is tested against a structural fixture. A live SDK installation is required to confirm compatibility with a specific LangGraph version.
