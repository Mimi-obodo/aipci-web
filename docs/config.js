// Optional Anthropic proxy for the static build.
//
// Leave workerUrl blank to run fully offline in the browser. The site works
// with no key and no server. To enable model calls, deploy the Worker in
// worker/ and put its URL here, for example:
// window.AIPCI_CONFIG = { workerUrl: "https://aipci-llm.example.workers.dev" };
window.AIPCI_CONFIG = { workerUrl: "", stageSeconds: 6.5 };
