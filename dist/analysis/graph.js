import { stableId } from "../util/hash.js";
const nodeId = (type, name) => stableId("apn", { type, name });
const componentNodeId = (component) => nodeId("component", `${component.kind}:${component.name}`);
export function buildGraph(input) {
    const nodes = new Map();
    const edges = new Map();
    let droppedNodes = 0;
    let droppedEdges = 0;
    const addNode = (node) => {
        const id = nodeId(node.type, node.name);
        if (nodes.has(id)) {
            const existing = nodes.get(id);
            nodes.set(id, {
                ...existing,
                evidence_refs: [...new Set([...existing.evidence_refs, ...node.evidence_refs])],
                attributes: { ...existing.attributes, ...node.attributes },
            });
            return id;
        }
        if (nodes.size >= input.maxNodes) {
            droppedNodes += 1;
            return id;
        }
        nodes.set(id, { ...node, node_id: id });
        return id;
    };
    const addEdge = (edge) => {
        if (!nodes.has(edge.from) || !nodes.has(edge.to)) {
            droppedEdges += 1;
            return;
        }
        if (edges.size >= input.maxEdges) {
            droppedEdges += 1;
            return;
        }
        const id = stableId("ape", {
            kind: edge.kind,
            from: edge.from,
            to: edge.to,
        });
        if (edges.has(id)) {
            const existing = edges.get(id);
            edges.set(id, {
                ...existing,
                evidence_refs: [...new Set([...existing.evidence_refs, ...edge.evidence_refs])],
            });
            return;
        }
        edges.set(id, { ...edge, edge_id: id });
    };
    const appEvidence = input.packageFacts?.evidence_id === null || input.packageFacts === null
        ? []
        : [input.packageFacts.evidence_id];
    const appId = addNode({
        type: "app",
        name: input.packageFacts?.package_name ?? "unknown-package",
        label: input.packageFacts?.version_name
            ? `${input.packageFacts.package_name} ${input.packageFacts.version_name}`
            : input.packageFacts?.package_name ?? "APK",
        attributes: {
            package_name: input.packageFacts?.package_name,
            version_name: input.packageFacts?.version_name,
            version_code: input.packageFacts?.version_code,
            min_sdk: input.packageFacts?.min_sdk,
            target_sdk: input.packageFacts?.target_sdk,
            class_count: input.packageFacts?.class_count,
            resource_count: input.packageFacts?.resource_count,
        },
        evidence_refs: appEvidence,
    });
    const permissions = new Set(input.packageFacts?.permissions ?? []);
    for (const component of input.components) {
        if (component.permission)
            permissions.add(component.permission);
    }
    for (const permission of permissions) {
        const permissionId = addNode({
            type: "permission",
            name: permission,
            label: permission,
            attributes: {
                requested_by_app: input.packageFacts?.permissions.includes(permission) ?? false,
            },
            evidence_refs: appEvidence,
        });
        addEdge({
            kind: "requests-permission",
            from: appId,
            to: permissionId,
            status: "fact",
            confidence: "high",
            evidence_refs: appEvidence,
            limitations: ["Manifest permission declarations do not prove runtime grants."],
        });
    }
    const actionNodes = new Map();
    for (const component of input.components) {
        const evidence = component.evidence_id === null ? appEvidence : [component.evidence_id];
        const id = addNode({
            type: "component",
            name: `${component.kind}:${component.name}`,
            label: component.name,
            attributes: {
                kind: component.kind,
                exported: component.exported,
                exported_default: component.exported_default,
                permission: component.permission,
                permission_source: component.permission_source,
                process: component.process,
                enabled: component.enabled,
                authorities: component.authorities,
                target_activity: component.target_activity,
                intent_filter_count: component.intent_filter_count,
                actions: component.actions,
                declaration_coverage: component.declaration_coverage,
            },
            evidence_refs: evidence,
        });
        addEdge({
            kind: "declares",
            from: appId,
            to: id,
            status: "fact",
            confidence: "high",
            evidence_refs: evidence,
            limitations: ["Static manifest declaration; runtime enabled/export state may differ."],
        });
        const className = component.target_activity ?? component.name;
        if (className.includes(".")) {
            const classId = addNode({
                type: "class",
                name: className,
                label: className,
                attributes: { source: "manifest-component", inspected: false },
                evidence_refs: evidence,
            });
            addEdge({
                kind: "implements",
                from: id,
                to: classId,
                status: "derivation",
                confidence: "medium",
                evidence_refs: evidence,
                limitations: [
                    "A manifest class name identifies the declared implementation; it does not prove which code path runs.",
                ],
            });
        }
        if (component.permission) {
            const permissionId = nodeId("permission", component.permission);
            addEdge({
                kind: "requires-permission",
                from: id,
                to: permissionId,
                status: "fact",
                confidence: "high",
                evidence_refs: evidence,
                limitations: ["Declared component permission; runtime enforcement is not observed."],
            });
        }
        for (const action of component.actions) {
            let actionId = actionNodes.get(action);
            if (actionId === undefined) {
                actionId = addNode({
                    type: "intent-action",
                    name: action,
                    label: action,
                    attributes: {},
                    evidence_refs: evidence,
                });
                actionNodes.set(action, actionId);
            }
            addEdge({
                kind: "handles-intent",
                from: id,
                to: actionId,
                status: "fact",
                confidence: "high",
                evidence_refs: evidence,
                limitations: [
                    "Intent-filter declarations are not computed Android matching rules or runtime routing.",
                ],
            });
        }
    }
    for (const inspection of input.classes) {
        const evidence = [inspection.evidence_id];
        const classNode = addNode({
            type: "class",
            name: inspection.class_name,
            label: inspection.class_name,
            attributes: {
                inspected: true,
                method_count: inspection.method_count,
                field_count: inspection.fields.length,
                inner_classes: inspection.inner_classes,
            },
            evidence_refs: evidence,
        });
        for (const method of inspection.methods.slice(0, 200)) {
            const methodName = `${method.name}${method.reported_signature.startsWith(method.name)
                ? method.reported_signature.slice(method.name.length)
                : method.reported_signature ? `(${method.reported_signature})` : ""}`;
            const methodNode = addNode({
                type: "method",
                name: `${inspection.class_name}#${method.name}:${method.overload_index ?? 0}`,
                label: `${inspection.class_name}.${methodName}`,
                attributes: {
                    class_name: inspection.class_name,
                    method_name: method.name,
                    signature: method.reported_signature,
                    overload_index: method.overload_index,
                    is_constructor: method.is_constructor,
                    dex_descriptor: method.dex_descriptor,
                },
                evidence_refs: evidence,
            });
            addEdge({
                kind: "declares-method",
                from: classNode,
                to: methodNode,
                status: "fact",
                confidence: "high",
                evidence_refs: evidence,
                limitations: ["Static class inventory; source positions remain unknown."],
            });
        }
    }
    for (const method of input.methods) {
        const evidence = [method.evidence_id];
        const classNode = addNode({
            type: "class",
            name: method.class_name,
            label: method.class_name,
            attributes: { inspected: true },
            evidence_refs: evidence,
        });
        const methodNode = addNode({
            type: "method",
            name: `${method.class_name}#${method.method_name}:${method.overload_index ?? 0}`,
            label: `${method.class_name}.${method.method_name}`,
            attributes: {
                class_name: method.class_name,
                method_name: method.method_name,
                signature: method.reported_signature,
                representation: method.representation,
                body_status: method.body_status,
                inspected: true,
            },
            evidence_refs: evidence,
        });
        addEdge({
            kind: "declares-method",
            from: classNode,
            to: methodNode,
            status: "fact",
            confidence: "high",
            evidence_refs: evidence,
            limitations: ["Selected method decompilation; runtime behavior is not observed."],
        });
        const urls = [...method.source_excerpt.matchAll(/https?:\/\/[^\s"'<>)\\]+/gu)]
            .map((match) => (match[0] ?? "").replace(/[.,;:]+$/u, "").slice(0, 500))
            .slice(0, 5);
        for (const url of new Set(urls)) {
            const endpointId = addNode({
                type: "endpoint",
                name: url,
                label: url,
                attributes: { source: "string-literal-in-inspected-method" },
                evidence_refs: evidence,
            });
            addEdge({
                kind: "exposes-endpoint",
                from: methodNode,
                to: endpointId,
                status: "hypothesis",
                confidence: "low",
                evidence_refs: evidence,
                limitations: [
                    "A URL string literal in decompiled source does not prove a request is made, reachable, or used at runtime.",
                ],
            });
        }
    }
    for (const trace of input.traces) {
        const evidence = [trace.evidence_id];
        const targetMethod = trace.method_name === null
            ? null
            : nodeId("method", `${trace.class_name}#${trace.method_name}:${trace.overload_index ?? 0}`);
        const targetClass = nodeId("class", trace.class_name);
        const target = targetMethod !== null && nodes.has(targetMethod) ? targetMethod : targetClass;
        if (!nodes.has(target)) {
            addNode({
                type: "class",
                name: trace.class_name,
                label: trace.class_name,
                attributes: { inspected: false, source: "reference-target" },
                evidence_refs: evidence,
            });
        }
        for (const reference of trace.references.slice(0, 100)) {
            if (reference.containing_class.length === 0 || reference.containing_class === "?") {
                continue;
            }
            const callerClass = addNode({
                type: "class",
                name: reference.containing_class,
                label: reference.containing_class,
                attributes: { inspected: false, source: "using-node" },
                evidence_refs: evidence,
            });
            addEdge({
                kind: "references",
                from: callerClass,
                to: target,
                status: "fact",
                confidence: "high",
                evidence_refs: evidence,
                limitations: [
                    "Direct DEX using-node inventory; reflection, JNI and dynamic dispatch are not inferred.",
                    "Static references do not establish runtime calls.",
                ],
            });
        }
    }
    if (input.signature !== null) {
        const evidence = input.signature.evidence_id === null ? [] : [input.signature.evidence_id];
        const signerId = addNode({
            type: "signer",
            name: input.signature.signer_certificate_sha256.join(",") || "unknown-signer",
            label: input.signature.signer_certificate_sha256.length > 0
                ? `cert:${input.signature.signer_certificate_sha256[0]?.slice(0, 16)}…`
                : "APK signer",
            attributes: {
                schemes: input.signature.schemes,
                signer_count: input.signature.signer_count,
                verified: false,
            },
            evidence_refs: evidence,
        });
        addEdge({
            kind: "signed-by",
            from: appId,
            to: signerId,
            status: "fact",
            confidence: "medium",
            evidence_refs: evidence,
            limitations: [
                "Signing-block structure only; no signature, certificate, revocation or authenticity verification is performed.",
            ],
        });
    }
    if (input.projection !== null) {
        const evidence = [input.projection.evidenceId];
        for (const dex of input.projection.dexEntries.slice(0, 50)) {
            const dexId = addNode({
                type: "dex",
                name: dex,
                label: dex,
                attributes: {},
                evidence_refs: evidence,
            });
            addEdge({
                kind: "contains-dex",
                from: appId,
                to: dexId,
                status: "fact",
                confidence: "high",
                evidence_refs: evidence,
                limitations: ["Container inventory; no execution."],
            });
        }
        for (const library of input.projection.nativeLibraries.slice(0, 50)) {
            const libraryId = addNode({
                type: "native-library",
                name: library,
                label: library,
                attributes: {},
                evidence_refs: evidence,
            });
            addEdge({
                kind: "loads-library",
                from: appId,
                to: libraryId,
                status: "derivation",
                confidence: "medium",
                evidence_refs: evidence,
                limitations: [
                    "Native library presence in the APK does not prove it is extracted, loaded or executed at runtime.",
                ],
            });
        }
    }
    for (const feature of input.features) {
        const evidence = [...feature.evidence_refs];
        const featureId = addNode({
            type: "feature",
            name: feature.query,
            label: feature.query,
            attributes: { status: feature.status, summary: feature.summary },
            evidence_refs: evidence,
        });
        for (const candidate of feature.candidates.slice(0, 20)) {
            const classId = addNode({
                type: "class",
                name: candidate.class_name,
                label: candidate.class_name,
                attributes: { inspected: candidate.inspected, source: "feature-search" },
                evidence_refs: candidate.evidence_id === null ? evidence : [candidate.evidence_id],
            });
            addEdge({
                kind: "relates-to-feature",
                from: featureId,
                to: classId,
                status: "hypothesis",
                confidence: candidate.score >= 6 ? "medium" : "low",
                evidence_refs: candidate.evidence_id === null ? evidence : [candidate.evidence_id],
                limitations: [
                    "Name and method matching proposes relevance; it does not prove the class implements the requested behavior.",
                ],
            });
        }
    }
    return {
        nodes: [...nodes.values()],
        edges: [...edges.values()],
        truncated_nodes: droppedNodes,
        truncated_edges: droppedEdges,
    };
}
//# sourceMappingURL=graph.js.map