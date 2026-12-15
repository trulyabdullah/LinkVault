import { detectPlatform } from "./src/utils/url.js";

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
];

for (const element of testCases) {
	console.log(detectPlatform(element.input) === element.expected);
}
