import { connect } from "@dockpost/sdk";
import { mount } from "svelte";

import App from "./App.svelte";
import "./base.css";
import ComposeWindow from "./ComposeWindow.svelte";
import { isComposeWindow, isMessageWindow } from "./format";
import { lang } from "./i18n.svelte";
import Reader from "./Reader.svelte";

const target = document.getElementById("app");
if (!target) throw new Error("missing #app element");
const dockpost = await connect();
lang.current = dockpost.language;
dockpost.on("language", ({ language }) => (lang.current = language));
// Select all works in text fields only: elsewhere it would mark the whole interface.
addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "a") return;
  if (!(event.target as Element).closest("input, textarea, [contenteditable]")) event.preventDefault();
});
if (isMessageWindow(dockpost.window)) mount(Reader, { target, props: { dockpost, message: dockpost.window } });
else if (isComposeWindow(dockpost.window)) mount(ComposeWindow, { target, props: { dockpost, writing: dockpost.window } });
else mount(App, { target, props: { dockpost } });
