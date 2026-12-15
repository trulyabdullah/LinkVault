import assert from "node:assert/strict";
import test from "node:test";
import { detectPlatform } from "./src/utils/url.ts";

const testCases = [
	{
		input: "https://www.instagram.com/reel/123",
		expected: "Instagram",
	},
	{
		input: "https://youtu.be/abc",
		expected: "YouTube",
	},
	{
		input: "https://chatgpt.com",
		expected: "ChatGPT",
	},
	{
		input: "http://facebook.com",
		expected: "Facebook",
	},
	{
		input: "https://example.com",
		expected: "Unknown",
	},
	{
		input: "https://fakeinstagram.com",
		expected: "Unknown",
	},
	{
		input: "https://instagram.com.evil.com",
		expected: "Unknown",
	},
	{
		input: "http://constructor",
		expected: "Unknown",
	},
	{
		input: "hello world",
		expected: null,
	},
	{
		input: "ftp://example.com",
		expected: null,
	},
	{ input: "https://www.pinterest.com/pin/1", expected: "Pinterest" },
	{ input: "https://pin.it/1", expected: "Pinterest" },
	{ input: "https://claude.ai/chat/1", expected: "Claude" },
	{ input: "https://leetcode.com/problems/two-sum", expected: "LeetCode" },
	{ input: "https://old.reddit.com/r/typescript", expected: "Reddit" },
	{ input: "https://m.youtube.com/watch?v=a", expected: "YouTube" },
	{ input: "https://chat.openai.com/c/1", expected: "ChatGPT" },
	{ input: "https://docs.google.com/document/d/1", expected: "Google" },
	{ input: "https://in.linkedin.com/in/sample", expected: "LinkedIn" },
	{ input: "https://example.org/?q=instagram.com", expected: "Unknown" },
	{ input: "https://user:pass@example.com/", expected: null },
	{ input: "https://www./empty-host", expected: null },
	{ input: "javascript:alert(1)", expected: null },
];

for (const { input, expected } of testCases) {
	test(`detectPlatform(${input}) returns ${expected}`, () => {
		assert.equal(detectPlatform(input), expected);
	});
}
