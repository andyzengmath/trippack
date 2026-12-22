// Real agent output captured on this Mac (SF/research/*.jsonl): Claude Code 2.1.332, Codex 0.178.0-alpha.5.
// The Codex mcp_tool_call result text is the dev server's sample data.

let claudeSample = #"""
{"type":"system","subtype":"init","cwd":"/private/tmp","session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f","tools":["WebFetch","WebSearch","ToolSearch"],"mcp_servers":[]}
{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"…"}},"session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_018GfxLwDKKTBqCVbVADpPVK","name":"ToolSearch","input":{"query":"select:WebFetch","max_results":1}}]},"session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f"}
{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_018GfxLwDKKTBqCVbVADpPVK"}]},"session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_01EC3k6FBv38kVvFKrSuyHeK","name":"WebFetch","input":{"url":"https://trippack.example.workers.dev/api/health","prompt":"Return the exact raw JSON response body verbatim, with no commentary."}}]},"session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f"}
{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_01EC3k6FBv38kVvFKrSuyHeK"}]},"session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f"}
{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"```json\n{\"ok\":"}},"session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f"}
{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"true}\n```"}},"session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"```json\n{\"ok\":true}\n```"}]},"session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f"}
{"type":"result","subtype":"success","is_error":false,"result":"```json\n{\"ok\":true}\n```","session_id":"2d08d08f-7fbd-4037-80a1-22f51e0d916f","num_turns":3}
"""#

let claudePartialSample = #"""
{"type":"system","subtype":"hook_started","session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"system","subtype":"init","session_id":"e0936d39-647b-468f-b286-06f67788e2b2","tools":["ToolSearch","WebFetch","WebSearch","mcp__trippack__add_items","mcp__trippack__add_module_items","mcp__trippack__create_trip","mcp__trippack__get_module","mcp__trippack__get_trip","mcp__trippack__list_modules","mcp__trippack__list_trips","mcp__trippack__promote_item","mcp__trippack__regenerate","mcp__trippack__set_check","mcp__trippack__update_item","mcp__trippack__update_trip","mcp__trippack__upsert_itinerary_item","mcp__trippack__upsert_module"],"mcp_servers":[{"name":"trippack","status":"connected","source":"dynamic"}]}
{"type":"stream_event","event":{"type":"message_start"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_start","index":0,"content_block":{"type":"thinking"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"…"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"thinking","thinking":""}]},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"index":0,"type":"content_block_stop"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_start","index":1,"content_block":{"type":"text"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_delta","index":1,"delta":{"text":"我先加","type":"text_delta"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_delta","index":1,"delta":{"text":"载 TripPack 的","type":"text_delta"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"我先加载 TripPac"}]},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"index":1,"type":"content_block_stop"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","name":"ToolSearch"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_01Puja4bMTFp5UCDgCsrRaHE","name":"ToolSearch","input":{"query":"select:mcp__trippack__list_trips"}}]},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"index":2,"type":"content_block_stop"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"message_stop"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_01Puja4bMTFp5UCDgCsrRaHE"}]},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"message_start"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_start","index":0,"content_block":{"type":"tool_use","name":"mcp__trippack__list_trips"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_01JL8NHEg8qxJMLG6raHXAhm","name":"mcp__trippack__list_trips","input":{}}]},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"index":0,"type":"content_block_stop"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"message_stop"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_01JL8NHEg8qxJMLG6raHXAhm"}]},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"message_start"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_start","index":0,"content_block":{"type":"text"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"text":"T","type":"text_delta"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"text":"ripPack 里一","type":"text_delta"}},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"TripPack 里一共"}]},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"index":0,"type":"content_block_stop"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"stream_event","event":{"type":"message_stop"},"session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
{"type":"result","subtype":"success","is_error":false,"result":"TripPack 里一共有 **3 趟行","session_id":"e0936d39-647b-468f-b286-06f67788e2b2"}
"""#

let codexSample = #"""
{"type":"thread.started","thread_id":"01a287d0-be5b-7211-b346-efdd5adacdbe"}
{"type":"item.completed","item":{"id":"item_0","type":"error","message":"Under-development features enabled: defer_mailbox_preemption. Under-development features are incomplete and may behave unpredictably. To suppress this warning, set `suppress_unstable_features_warning = true` in /Users/x/.codex/config.toml.","severity":"warning"}}
{"type":"turn.started"}
{"type":"item.completed","item":{"id":"item_1","type":"agent_message","text":"正在用 TripPack 的 `list_trips` 统计行程。","phase":"commentary"}}
{"type":"item.started","item":{"id":"item_2","type":"tool_call","tool":"exec"}}
{"type":"item.completed","item":{"id":"item_2","type":"tool_call","tool":"exec"}}
{"type":"item.started","item":{"id":"item_3","type":"tool_call","tool":"exec"}}
{"type":"item.started","item":{"id":"item_4","type":"mcp_tool_call","server":"trippack","tool":"list_trips","arguments":{},"result":null,"error":null,"status":"in_progress"}}
{"type":"item.completed","item":{"id":"item_4","type":"mcp_tool_call","server":"trippack","tool":"list_trips","arguments":{},"result":{"content":[{"type":"text","text":"共 3 趟行程\n\n[{\"id\":\"sample-default\",\"name\":\"Seattle 出差\",\"startDate\":\"2026-11-08\",\"endDate\":\"2026-11-12\",\"destinations\":[{\"city\":\"Seattle\",\"country\":\"US\"}],\"tags\":[\"工作\"],\"theme\":\"default\",\"travelerCount\":1},{\"id\":\"sample-ski\",\"name\":\"Colorado 滑雪\",\"startDate\":\"2027-01-07\",\"endDate\":\"2027-01-17\",\"destinations\":[{\"city\":\"Denver\",\"country\":\"US\"}],\"tags\":[\"滑雪\",\"火锅\"],\"theme\":\"ski\",\"travelerCount\":3},{\"id\":\"sample-home\",\"name\":\"回国 · 上海\",\"startDate\":\"2027-02-16\",\"endDate\":\"2027-03-08\",\"destinations\":[{\"city\":\"上海\",\"country\":\"CN\"}],\"tags\":[],\"theme\":\"home\",\"travelerCount\":1}]"}],"structured_content":null},"error":null,"status":"completed"}}
{"type":"item.completed","item":{"id":"item_3","type":"tool_call","tool":"exec"}}
{"type":"item.completed","item":{"id":"item_5","type":"agent_message","text":"3","phase":"final_answer"}}
{"type":"turn.completed","usage":{"input_tokens":26972,"cached_input_tokens":26370,"cache_write_input_tokens":593,"output_tokens":145,"reasoning_output_tokens":0}}
"""#

let codexResumeSample = #"""
{"type":"thread.started","thread_id":"01a287d0-be5b-7211-b346-efdd5adacdbe"}
{"type":"item.completed","item":{"id":"item_0","type":"error","message":"Under-development features enabled: defer_mailbox_preemption. Under-development features are incomplete and may behave unpredictably. To suppress this warning, set `suppress_unstable_features_warning = true` in /Users/x/.codex/config.toml.","severity":"warning"}}
{"type":"turn.started"}
{"type":"item.completed","item":{"id":"item_1","type":"agent_message","text":"刚才查到 3 个行程。我会用 `apply_patch` 创建 `note.txt`，并原样贴出工具返回的结果。","phase":"commentary"}}
{"type":"item.completed","item":{"id":"item_2","type":"agent_message","text":"刚才查到 3 个行程。\n\n`note.txt` 创建失败，`apply_patch` 返回原文：\n\n```text\nScript error:\npatch rejected: writing is blocked by read-only sandbox; rejected by user approval settings\n```","phase":"final_answer"}}
{"type":"turn.completed","usage":{"input_tokens":45581,"cached_input_tokens":44819,"cache_write_input_tokens":747,"output_tokens":280,"reasoning_output_tokens":7}}
"""#
