import { describe, expect, it } from "vitest";
import { placeInOrder } from "../../src/shared/vault-model/child-order.js";

describe("폴더 안 순서", () => {
  const visible = ["가.html", "나", "다.html"];

  it("기준 위·아래, 맨 앞·맨 끝에 넣는다", () => {
    expect(placeInOrder(visible, ["새.html"], { side: "after", anchor: "가.html" })).toEqual(["가.html", "새.html", "나", "다.html"]);
    expect(placeInOrder(visible, ["새.html"], { side: "before", anchor: "다.html" })).toEqual(["가.html", "나", "새.html", "다.html"]);
    expect(placeInOrder(visible, ["새.html"], { side: "first" })).toEqual(["새.html", "가.html", "나", "다.html"]);
    expect(placeInOrder(visible, ["새.html"], { side: "last" })).toEqual(["가.html", "나", "다.html", "새.html"]);
  });

  it("이미 있던 항목은 옛 자리에서 빼서 옮기고, 기준이 없으면 맨 끝에 둔다", () => {
    expect(placeInOrder(visible, ["다.html"], { side: "first" })).toEqual(["다.html", "가.html", "나"]);
    expect(placeInOrder(visible, ["가.html", "나"], { side: "after", anchor: "다.html" })).toEqual(["다.html", "가.html", "나"]);
    expect(placeInOrder(visible, ["새.html"], { side: "before", anchor: "없음" })).toEqual(["가.html", "나", "다.html", "새.html"]);
  });
});
