import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultJokersFrame, frameImageUrl, parseJokersFrame, publishedJokersFrame, visibleJokersFrame } from "./jokers-frame-settings.ts";

const png = "data:image/png;base64,aaaa";
const webp = "data:image/webp;base64,AAAA+/8=";
const jpeg = "data:image/jpeg;base64,bbbb";

test("sin datos el marco queda vacío y al tamaño del rodillo", () => {
  assert.deepEqual(parseJokersFrame(""), defaultJokersFrame);
  assert.deepEqual(parseJokersFrame("{"), defaultJokersFrame);
  assert.equal(frameImageUrl(""), "");
});

test("solo acepta png, jpeg o webp en data url y descarta el resto", () => {
  assert.equal(frameImageUrl(png), png);
  assert.equal(frameImageUrl(webp), webp);
  assert.equal(frameImageUrl(jpeg), jpeg);
  assert.equal(frameImageUrl("javascript:alert(1)"), "");
  assert.equal(frameImageUrl("data:text/html;base64,aaaa"), "");
  assert.equal(frameImageUrl("data:image/svg+xml;base64,aaaa"), "");
  assert.equal(frameImageUrl(`${png}${"a".repeat(1_400_000)}`), "");
  assert.deepEqual(parseJokersFrame(JSON.stringify({ image: "javascript:alert(1)", scale: 150 })), {
    image: "",
    scale: 150,
    width: 100,
    height: 100,
  });
});

test("sin imagen local la casa usa el marco publicado", () => {
  assert.deepEqual(visibleJokersFrame(defaultJokersFrame), publishedJokersFrame);
  assert.equal(publishedJokersFrame.scale, 112);
  assert.equal(publishedJokersFrame.width, 93);
  assert.equal(publishedJokersFrame.height, 102);
  assert.equal(visibleJokersFrame({ image: png, scale: 140, width: 80, height: 160 }).image, png);
});

test("tamaño, largo y alto quedan dentro de los límites", () => {
  assert.deepEqual(parseJokersFrame('{"scale":"10","width":999,"height":"no"}'), {
    image: "",
    scale: 40,
    width: 240,
    height: 100,
  });
  assert.deepEqual(parseJokersFrame('{"scale":500,"width":39.4,"height":240.6}'), {
    image: "",
    scale: 200,
    width: 40,
    height: 240,
  });
  assert.deepEqual(parseJokersFrame(JSON.stringify({ image: webp, scale: 120, width: 140, height: 80 })), {
    image: webp,
    scale: 120,
    width: 140,
    height: 80,
  });
});
