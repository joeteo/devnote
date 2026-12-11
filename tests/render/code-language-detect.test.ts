import { describe, expect, it } from "vitest";
import { detectCodeLanguage } from "../../src/shared/render/code-language-detect.js";
import { CODE_LANGUAGES } from "../../src/shared/render/code-languages.js";

describe("코드 언어 감지", () => {
  it.each([
    ["#!/bin/bash\necho hi", "bash"],
    ["\n#!/usr/bin/env python3\nprint(1)", "python"],
    ["#!/usr/bin/env node\nconsole.log(1)", "javascript"],
    ["#!/usr/bin/pwsh\nGet-ChildItem", "powershell"],
    ['{ "a": 1, "b": [true, null] }', "json"],
    ["[1, 2, 3]", "json"],
    ['<?xml version="1.0"?>\n<a/>', "xml"],
    ['<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope">\n</soap:Envelope>', "xml"],
    ["<!DOCTYPE html>\n<html></html>", "html"],
    ["diff --git a/x b/x\nindex 1..2", "diff"],
    ["--- a/x.c\n+++ b/x.c\n@@ -1 +1 @@\n-a\n+b", "diff"],
    ["@echo off\nset A=1", "bat"],
    ["echo off\ndir", "bat"],
    ["cmake_minimum_required(VERSION 3.20)\nproject(fw C)", "cmake"],
  ])("%j → %s", (text, language) => {
    expect(detectCodeLanguage(text)).toBe(language);
  });

  it.each([
    ["#include <stdio.h>\nint main(void) { return 0; }"],
    ["#define LED_PIN 5"],
    ["static void led_on(void)\n{\n    HAL_GPIO_WritePin(GPIOA, GPIO_PIN_5, GPIO_PIN_SET);\n}"],
    ["uint32_t crc32(const uint8_t *data, size_t len) {\n  uint32_t crc = 0xFFFFFFFF;\n  return ~crc;\n}"],
    ["HAL_StatusTypeDef init(void)\n{\n  return HAL_OK;\n}"],
    ["HAL_GPIO_WritePin(GPIOA, GPIO_PIN_5, GPIO_PIN_SET);\nHAL_Delay(100);"],
    ["if (status != HAL_OK) {\n    Error_Handler();\n}"],
    ["huart->Instance = USART2"],
    ["typedef struct {\n  int x;\n} point;"],
    ["// import 와 let x = 는 주석이라 본다\nprintf(\"$HOME => %d\\n\", x);"],
    ["do\n{\n  i++;\n} while (i < 10);"],
    ["#  include \"main.h\""],
  ])("C: %j", (text) => {
    expect(detectCodeLanguage(text)).toBe("c");
  });

  it.each([
    ["#include <vector>\nstd::vector<int> v;"],
    ["class Motor {\npublic:\n  void start();\n};"],
    ["namespace fw {\nint x;\n}"],
    ["template <typename T>\nT max(T a, T b);"],
  ])("C++: %j", (text) => {
    expect(detectCodeLanguage(text)).toBe("cpp");
  });

  it.each([
    ["{ a: 1 }"],
    ["#!/usr/bin/perl\nprint 1;"],
    ["ls -al"],
    ["use std::io;"],
    ["name: x"],
    ["<div><p>a</p></div>"],
    ["--- a\nb"],
    [""],
    ["a = b + 1"],
    ["const x = 1;\nfoo(x);"],
    ["let mut v = Vec::new();"],
    ["function f() { return 1; }"],
    ["def f():\n    return 1"],
    ["if (x > 1):\n    pass"],
    ["for i in 1 2 3; do\n  echo $i\ndone"],
    ["if [ -f a ]; then\n  rm a;\nfi"],
    ["public static void main(String[] args) {\n}"],
    ["System.out.println(x);"],
    ["console.log(x);"],
    ["func main() {\n  x := 1\n}"],
    ["SELECT * FROM t WHERE a = 1;"],
    [".box {\n  color: red;\n}"],
    ["module top(input clk);\nendmodule"],
    ["using System;\nclass A {}"],
    ["# define the path\nexport PATH=$HOME/bin:$PATH"],
  ])("감지하지 않음: %j", (text) => {
    expect(detectCodeLanguage(text)).toBeNull();
  });

  it("돌려주는 id 는 모두 언어 목록에 있다", () => {
    const ids = new Set(CODE_LANGUAGES.map((language) => language.id));
    for (const language of ["bash", "python", "javascript", "powershell", "json", "xml", "html", "diff", "bat", "cmake", "c", "cpp"]) expect(ids.has(language)).toBe(true);
  });
});
