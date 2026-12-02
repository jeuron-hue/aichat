# aichat: change history

What changed in each version, newest first. Each heading gives the version, the date and time it was released (Singapore time, 24-hour) and what changed.

## v0.1.0, 03/12/26 0043 hrs
- First version. Sign in with your travelboard login; pick Claude, ChatGPT, Gemini, DeepSeek or Qwen and a model, and chat. Replies stream in and show time taken and tokens.
- Call in a second AI: side by side (both answer each message on their own) or AI 2 replies to AI 1, with "Another round" to let them carry on.
- Model pickers offer suggested ids and each provider's live list; "Other model id" takes any id.
- Nothing is saved: the chat lives in the tab and ends when you close or reload it. Closing the tab also signs you out.
- Keys stay in Supabase: Edge Function ac-chat v1 in the travelboard project holds them as AC_* secrets and admits only your account.

## Brief, 03/12/26 0029 hrs
- Gary's brief: a chat page that loads in Chrome from any PC, with a model selector that calls Claude, ChatGPT, Gemini, DeepSeek or Qwen through their APIs. Chat with the AI chosen; call in at most two, both ways (side by side, and the second responding to the first). No chat history or memory kept: everything ends when the chat ends. API keys stored somewhere safe.
