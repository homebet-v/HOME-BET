import assert from "node:assert/strict";
import { test } from "node:test";
import { chatDropDecision, chatImageType } from "./chat-attachment.ts";

test("una captura png, jpg o webp se adjunta y el resto no", () => {
  assert.equal(chatImageType({ name: "captura.png", type: "" }), "image/png");
  assert.equal(chatImageType({ name: "foto.JPEG", type: "" }), "image/jpeg");
  assert.equal(chatImageType({ name: "image.webp", type: "image/webp" }), "image/webp");
  assert.equal(chatImageType({ name: "nota.txt", type: "text/plain" }), "");
  assert.equal(chatDropDecision([{ name: "captura.png", type: "image/png", size: 20 }]), "attach");
  assert.equal(chatDropDecision([{ name: "archivo.pdf", type: "application/pdf", size: 20 }, { name: "captura.jpg", type: "", size: 10 }]), "attach");
  assert.equal(chatDropDecision([{ name: "animacion.gif", type: "image/gif", size: 20 }]), "reject");
  assert.equal(chatDropDecision([]), "ignore");
  assert.equal(chatDropDecision([{ name: "vacio.png", type: "image/png", size: 0 }]), "ignore");
});
