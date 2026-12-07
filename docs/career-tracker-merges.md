# Career tracker merges

The hosted custom app connects to `/api/career/merge-mcp` over Streamable HTTP. Its OAuth resource is the absolute endpoint URL and its scope is `career:merge`. The existing synthetic tracker and recruiter connections retain their own resources and scopes.

| Tool | Inputs | Result |
| --- | --- | --- |
| `list_tracker_records` | Optional kind and zero-based offset | Active applications and opportunities, 50 per page |
| `get_tracker_record` | Record ID | Record summary, related IDs, original timeline owners, event IDs and timestamps |
| `preview_tracker_merge` | Survivor ID in `keep`, redundant ID in `archive`, optional `crossType` | Immutable plan, SHA-256 fingerprint and Admin review path |
| `get_merge_status` | Fingerprint | Plan state or applied receipt |
| `apply_tracker_merge` | Exact approved fingerprint | Receipt, approval-required, stale or retry status |

Show the proposed survivor and archive IDs and provide the returned review path. Gavin reviews the exact plan in Admin. After approval, submit its fingerprint unchanged. If stale, generate a new preview and obtain a new approval. Supply only IDs, filters, fingerprints and the explicit cross-type flag in tool arguments. Email snippets, subjects, contact details, free-text notes and event summaries stay out of MCP responses.

The redundant record and its event list remain under their original storage keys. The active index drops the redundant ID, and the survivor timeline reads events from each original owner. Archived item pages retain the original record, notes, sources, events and resume data. The receipt identifies the fingerprint, reviewer, timestamps and both IDs. Redis checks the plan, state, record values, index membership and child collections before committing the archive and relationship updates in one Lua invocation. Existing plans are versioned by content. No data migration is needed.

## Release and connection refresh

1. Review the local branch and approve deployment of the checkout through the site's normal release process. The merge endpoint uses the site's existing Admin store and OAuth secret.
2. Register the merge MCP endpoint as a separate OAuth connection using the established hosted Career Ops app setup. Use `https://www.gavinwhitlock.com/api/career/merge-mcp` and request `career:merge`. The endpoint publishes its protected-resource metadata at `/.well-known/oauth-protected-resource/api/career/merge-mcp`. The existing client ID and ChatGPT callback remain configured in the site's OAuth module.
3. Refresh the custom app's tool discovery and authorize the new connection in Admin. Verify discovery returns exactly the five tools above. Point the deduplication skill at this connection. Approval is available only in the signed-in Admin review form.
4. For a real pair, inspect its records and history, generate its own preview, and review its exact plan before applying.
