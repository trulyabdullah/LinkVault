# Lesson 1 · Where does the next link go?

Imagine you just saved a YouTube tutorial and moved it to **Learning**. You paste a music video next. Which folder should open?

Run `npm run demo` from the project root. Watch the two YouTube links in the final table. All data disappears when the command ends.

## 1. Follow the IDs

Open [demo.js](../demo.js). The variable `vault` starts empty. Each successful save returns a new version of that vault. The example keeps the new version with `vault = result.vault`.

Here's a simplified view of the same data with short IDs for readability.

| Record | Before moving the tutorial | After moving the tutorial |
| --- | --- | --- |
| YouTube's default folder | F1 · YouTube | F1 · YouTube |
| Tutorial's folder | F1 · YouTube | F2 · Learning |
| Next music video's destination | F1 · YouTube | F1 · YouTube |

Your original [Bookmark](../src/types/bookmark.ts) already had the right field for this. A bookmark has one `folderId`. The new [SiteRule](../src/types/vault.ts) has its own `folderId`. Moving one bookmark changes just its field. Renaming a folder keeps its ID, so both kinds of references still work.

## 2. Read the save function in order

1. [parseLink](../src/utils/url.ts) reads the URL once. It accepts full HTTP(S) links, rejects embedded credentials and separates the actual hostname from the rest of the URL. The dot in `host.endsWith("." + domain)` is what distinguishes `m.youtube.com` from `fakeyoutube.com`.
2. [saveBookmark](../src/services/bookmarkService.ts) checks the whole vault for a matching URL before creating anything. The URL parser treats `https://EXAMPLE.org:443` and `https://example.org/` as equal. A different query or fragment can mean a different destination, so we keep both. YouTube aliases share a folder, but different URLs for the same video can still be saved separately.
3. Known sites use a shared key like `platform:YouTube`. Other sites use a key like `host:example.org`. We group `www.example.org` with `example.org` while keeping `blog.example.org` separate. We never need to visit the site to decide.
4. An existing rule gives us a folder ID. For a new site, [getOrCreateFolder](../src/services/folderService.ts) reuses a matching name or creates a folder. For unknown sites the user supplies that name. A name like ` learning ` matches `Learning`.
5. The service returns a new vault. The spread in `[...vault.bookmarks, bookmark]` makes an array containing the old bookmarks plus the new one. The earlier array stays unchanged. React can then render the updated state.

## 3. Let TypeScript guide the screen

The [save result](../src/services/bookmarkService.ts) is a **discriminated union**. That means it has several possible shapes, and the `status` field tells TypeScript which one you're holding.

| Status | What the UI should do |
| --- | --- |
| `invalid-url` | Keep the text and ask for a full HTTP or HTTPS link. |
| `needs-folder` | Show the hostname and let the user choose or create a folder. Retry the same input with `folderName`. |
| `duplicate` | Show the saved bookmark in its current folder. Keep its note and title. |
| `saved` | Put the new vault into React state and clear the form. |

In the React form, the success branch will look like this.

```ts
const result = saveBookmark(vault, { url, title, notes });
if (result.status === "saved") {
  setVault(result.vault);
}
```

Try reading `result.vault` before the `if` in a TypeScript editor. TypeScript will flag it because the three other results don't include a new vault. This is called **narrowing**.

## 4. See why tests matter

Run `npm test` to exercise the [URL cases](../test.js) and [bookmark scenarios](../test/bookmarks.test.js). A failed assertion stops the test from passing. Run `npm run typecheck` to check the TypeScript separately.

The original import of `url.js` passed the type check and failed when Node tried to load it. This project uses `noEmit`, so there was no generated JavaScript file. We now import `url.ts` directly and allow TypeScript extensions in [tsconfig.json](../tsconfig.json). See [Node's TypeScript guide](https://nodejs.org/docs/latest-v24.x/api/typescript.html) and [the built-in test runner](https://nodejs.org/docs/latest-v24.x/api/test.html).

## Your turn

Add a platform you use, such as Stack Overflow. Start by adding these two cases to the array in [test.js](../test.js).

```js
{ input: "https://stackoverflow.com/questions/123", expected: "Stack Overflow" },
{ input: "https://fakestackoverflow.com", expected: "Unknown" },
```

Predict which one fails, run `npm test`, then add a single entry to `platforms` in [url.ts](../src/utils/url.ts) and run the tests again. The existing matcher handles subdomains. Try explaining why the fake domain stays unknown.

Next we'll connect these results to the paste form in [milestone 2](../ROADMAP.md#2-put-the-save-flow-on-screen). The current code has no persistent storage, authentication or encryption. Use public sample URLs for practice.
