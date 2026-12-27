# YouTube Accelerator

Speed up YouTube videos and Shorts up to 8×. Use the comma and period keys (the keys marked < and >) to adjust playback, R to reset, S for subtitles and Q for quality. Customize speed and hotkeys in the extension popup.

## Analyze with ChatGPT

Load this folder and FastGPT as unpacked extensions in the same regular Brave or Chrome profile. Reload updated extensions and refresh any open YouTube pages.

1. Open YouTube Accelerator’s popup and copy the ID shown under **Analyze with ChatGPT**.
2. In FastGPT, expand **Extension access**, paste that ID into **Trusted extension ID** and click **Allow**.
3. Copy **This extension’s ID** from FastGPT into YouTube Accelerator’s **FastGPT extension ID** field and click **Save**. Use only the ID of your trusted FastGPT installation.
4. Sign in to ChatGPT. On desktop YouTube, choose **Analyze with ChatGPT** from a video preview’s three-dot menu or click the sparkle immediately left of the three dots under an open video.

Edit **Analysis prompt** in the popup and click **Save**. The next analysis uses your instructions followed by a blank line and the video data in triple backticks. If captions are missing, a note tells ChatGPT to use only metadata and comments. Click **Restore default** and **Save** to reset the prompt.

Each click asks FastGPT to open a Temporary Chat and automatically submit one message. You can switch tabs while captions are loading. Once FastGPT opens the new chat, keep it selected until it sends. Editing the draft, pressing Escape or switching tabs can cancel submission. If delivery is uncertain, check the chat before clicking again. To revoke access, disconnect the extension in FastGPT and clear the ID here.

## What gets sent

The extension requests the selected watch page, captions and up to 100 top comments using your YouTube session. It sends available video and channel details, description, chapters, engagement counts, timestamped captions and comment text with available likes, pinned status and inline creator replies. The prompt asks for a summary, linked claims, credibility assessment and viewer reactions in Russian for Russian videos and English otherwise.

If direct caption requests fail on the current watch page, the extension reads the open transcript or clicks YouTube’s Show transcript button. It may expand the description and leave the panel open. For previews or if that fails, a muted background tab may briefly open to read YouTube’s transcript. This can affect watch history. If you switch to that tab, the extension leaves it open. If captions remain unavailable, choose **Send without captions** or **Cancel**. Missing comments or metadata do not block analysis.

FastGPT accepts up to 200,000 UTF-16 code units. Long messages omit comments first, then use labeled transcript excerpts distributed across the video. ChatGPT may apply a smaller limit or turn long pastes into attachments, which can stop automatic delivery.

YouTube Accelerator stores the receiver ID and custom prompt locally and does not save collected content. The message goes to FastGPT and ChatGPT, so consider the sensitivity of private videos before clicking. YouTube can change its menus, transcript and comment formats.

## Verification

Run `node --test test.mjs` with a current Node.js release. The optional saved-page check uses the example files `YouTube.html` and `youtube-opened.html` in Downloads. Browser and FastGPT calls in the tests are simulated.

[Chrome Web Store listing](https://chrome.google.com/webstore/detail/youtube-accelerator/kkbkajnjcpgpfkhgkcckeaindpjgfgib)
