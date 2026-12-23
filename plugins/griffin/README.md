# Kairos Griffin API integration

This directory is a placeholder for Kairos-side API client adapters. It must not contain a copy of Griffin's model runtime, training pipeline, tokenizer, parsers or MLOps implementation.

Kairos consumes Griffin through server-side HTTP APIs. The intended first package is a thin client providing authentication, typed contracts, capability discovery, timeouts, retry policy and safe error handling.

Feature adapters for document parsing, curriculum extraction, semantic mapping and report evaluation may be added only when Griffin publishes the corresponding endpoint and versioned schema.

Do not call Griffin directly from React or expose the Griffin API key in browser code. Do not claim specialised capabilities are live when only generic chat/generation endpoints are deployed.

See [Kairos Griffin API Integration Architecture](../../docs/GRIFFIN_BACKEND_PLUGIN_ARCHITECTURE.md).

**Implementation status:** documentation/placeholder only. No runtime client or backend API is implemented in this directory yet.