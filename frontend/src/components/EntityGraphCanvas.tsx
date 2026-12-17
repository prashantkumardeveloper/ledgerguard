"use client";

import React, { useMemo, useState } from "react";
import { useTheme } from "next-themes";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Activity,
  Building2,
  CreditCard,
  Laptop,
  ShieldAlert,
  User,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface GraphNodeData {
  id: string;
  entity_type: "customer" | "account" | "device" | "counterparty" | "transaction";
  label: string;
  sublabel: string;
  degree: number;
  is_suspicious: boolean;
  component_id: number;
  details: Record<string, unknown>;
  [key: string]: unknown;
}

export interface GraphPayload {
  nodes: Array<Node<GraphNodeData>>;
  edges: Array<Edge>;
  stats: {
    total_nodes: number;
    total_edges: number;
    connected_components: number;
    suspicious_edges: number;
    mule_networks_detected: number;
  };
  mule_networks: Array<{
    component_id: number;
    node_count: number;
    customer_count: number;
    shared_device_count: number;
    shared_beneficiary_count: number;
    suspicious_edge_count: number;
    risk_assessment: string;
    sample_nodes: string[];
  }>;
}

const TYPE_META: Record<
  string,
  {
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    badge: string;
  }
> = {
  customer: {
    icon: User,
    accent: "border-sky-500/60 bg-sky-500/10 text-sky-400",
    badge: "Customer",
  },
  account: {
    icon: CreditCard,
    accent: "border-indigo-500/60 bg-indigo-500/10 text-indigo-400",
    badge: "Account",
  },
  device: {
    icon: Laptop,
    accent: "border-amber-500/60 bg-amber-500/10 text-amber-400",
    badge: "Device",
  },
  counterparty: {
    icon: Building2,
    accent: "border-emerald-500/60 bg-emerald-500/10 text-emerald-400",
    badge: "Beneficiary",
  },
  transaction: {
    icon: Activity,
    accent: "border-violet-500/60 bg-violet-500/10 text-violet-400",
    badge: "Txn",
  },
};

function EntityNode({ data }: NodeProps<Node<GraphNodeData>>) {
  const meta = TYPE_META[data.entity_type] || TYPE_META.customer;
  const Icon = meta.icon;

  return (
    <div
      className={cn(
        "min-w-[190px] max-w-[225px] rounded-xl border bg-card px-3 py-2.5 shadow-md transition-all",
        data.is_suspicious
          ? "border-rose-500/80 ring-2 ring-rose-500/20"
          : "border-border hover:border-primary/60"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-primary !w-2 !h-2" />
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border", meta.accent)}>
            <Icon className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">{data.label}</p>
            <p className="truncate text-[10px] text-muted-foreground">{data.sublabel}</p>
          </div>
        </div>
        {data.is_suspicious && (
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-500" />
        )}
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground border-t border-border/60 pt-1.5">
        <span>{meta.badge}</span>
        <span>
          Comp #{data.component_id} • {data.degree} links
        </span>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-primary !w-2 !h-2" />
    </div>
  );
}

const nodeTypes = { entityNode: EntityNode };

export function EntityGraphCanvas({
  graph,
  heightClass = "h-[540px]",
}: {
  graph: GraphPayload | null;
  heightClass?: string;
}) {
  const { resolvedTheme } = useTheme();
  const [selectedNode, setSelectedNode] = useState<GraphNodeData | null>(null);

  const styledEdges = useMemo(() => {
    if (!graph) return [];
    return graph.edges.map((e) => {
      const susp = Boolean((e.data as { is_suspicious?: boolean } | undefined)?.is_suspicious);
      return {
        ...e,
        style: {
          stroke: susp ? "#f43f5e" : "#64748b",
          strokeWidth: susp ? 2.2 : 1.4,
        },
        labelStyle: {
          fill: susp ? "#fb7185" : "#94a3b8",
          fontSize: 9,
          fontWeight: 600,
        },
      };
    });
  }, [graph]);

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-border bg-card/50 text-xs text-muted-foreground">
        No entity relationship links available for this scope.
      </div>
    );
  }

  return (
    <div className="relative rounded-xl border border-border bg-card overflow-hidden">
      <div className={cn("w-full", heightClass)}>
        <ReactFlow
          nodes={graph.nodes}
          edges={styledEdges}
          nodeTypes={nodeTypes}
          colorMode={resolvedTheme === "light" ? "light" : "dark"}
          fitView
          minZoom={0.25}
          maxZoom={1.75}
          onNodeClick={(_evt, node) => setSelectedNode(node.data)}
        >
          <Background gap={18} size={1} color="rgba(148,163,184,0.18)" />
          <Controls />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) => ((n.data as GraphNodeData)?.is_suspicious ? "#f43f5e" : "#38bdf8")}
          />
        </ReactFlow>
      </div>

      {/* Selected Entity Details Drawer */}
      {selectedNode && (
        <div className="absolute right-3 top-3 z-10 w-72 rounded-xl border border-border bg-card/95 p-4 shadow-xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-2 border-b border-border pb-2.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                {selectedNode.entity_type}
              </p>
              <h4 className="text-sm font-semibold text-foreground">{selectedNode.label}</h4>
              <p className="text-xs text-muted-foreground">{selectedNode.sublabel}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNode(null)}
              className="rounded p-1 text-muted-foreground hover:bg-accent"
              aria-label="Close entity details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Component ID</span>
              <span className="font-mono font-medium">#{selectedNode.component_id}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Connected Edges</span>
              <span className="font-mono font-medium">{selectedNode.degree}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Suspicious Flag</span>
              <span className={selectedNode.is_suspicious ? "text-rose-500 font-semibold" : "text-emerald-500"}>
                {selectedNode.is_suspicious ? "Flagged" : "Normal"}
              </span>
            </div>
            {Object.entries(selectedNode.details || {}).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <span className="text-muted-foreground capitalize">{k.replace(/_/g, " ")}</span>
                <span className="font-mono text-right truncate max-w-[140px]">
                  {v === null || v === undefined ? "—" : String(v)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
