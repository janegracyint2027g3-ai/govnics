"""
Knowledge Graph Impact Analyzer & Non-Destructive Synchronizer.
Creates and updates versioned relationships in knowledge_graph.json:
- Document -> HAS_VERSION -> Version
- Version -> SUPERSEDES -> Previous Version
- Version -> AMENDS -> Regulatory Provision
- Version -> AFFECTS -> Compliance Obligation
- Version -> ISSUED_BY -> Regulatory Authority
- Version -> APPLIES_TO -> Industry
- Version -> APPLIES_IN -> Jurisdiction
Never deletes historical nodes or relationships.
"""

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Dict, Any, List, Optional

try:
    from config import REPORTS_DIR
except ImportError:
    REPORTS_DIR = Path(__file__).resolve().parent.parent / "reports"


class VersionImpactAnalyzer:
    """Evaluates regulatory change impact on obligations and syncs Knowledge Graph non-destructively."""

    def __init__(self, kg_path: Optional[Path] = None):
        self.kg_path = kg_path or (REPORTS_DIR / "knowledge_graph.json")

    def _load_kg(self) -> Dict[str, Any]:
        if self.kg_path.exists():
            try:
                return json.loads(self.kg_path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                pass
        return {
            "version": "3.6.0-versioned",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "nodes_count": 0,
            "edges_count": 0,
            "nodes": [],
            "edges": [],
        }

    def sync_approved_version(
        self,
        document: Dict[str, Any],
        version: Dict[str, Any],
        changes: List[Dict[str, Any]],
        previous_version: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        if version.get("approval_status") != "APPROVED":
            raise ValueError("Knowledge Graph synchronization is only allowed for APPROVED versions.")

        kg = self._load_kg()
        nodes: List[Dict[str, Any]] = kg.setdefault("nodes", [])
        edges: List[Dict[str, Any]] = kg.setdefault("edges", [])

        node_index = {n["id"]: n for n in nodes}
        edge_set = {(e["source"], e["target"], e["relation"]) for e in edges}

        def upsert_node(nid: str, label: str, ntype: str, props: Dict[str, Any]):
            if nid in node_index:
                node_index[nid].setdefault("properties", {}).update(props)
            else:
                node = {"id": nid, "label": label, "type": ntype, "properties": props}
                nodes.append(node)
                node_index[nid] = node

        def add_edge(src: str, tgt: str, rel: str):
            key = (src, tgt, rel)
            if key not in edge_set:
                edge_set.add(key)
                edges.append({"source": src, "target": tgt, "relation": rel})

        doc_code = document["document_code"]
        doc_node_id = f"ACT_{doc_code}"
        ver_num = version["version_number"]
        ver_node_id = f"VER_{doc_code}_{ver_num}"

        meta = {}
        if isinstance(document.get("metadata_json"), str):
            try:
                meta = json.loads(document["metadata_json"])
            except json.JSONDecodeError:
                meta = {}
        elif isinstance(document.get("metadata"), dict):
            meta = document["metadata"]

        authority = document.get("issuing_authority", "Unknown Authority")
        jurisdiction = document.get("jurisdiction", "India")
        industry = meta.get("industry", "Cross-Industry")

        auth_node_id = f"AUTH_{self._slug(authority)}"
        jur_node_id = f"JUR_{self._slug(jurisdiction)}"
        ind_node_id = f"IND_{self._slug(industry)}"

        # Mark any existing version nodes for this document as non-current (preserving nodes/edges!)
        for n in nodes:
            if n.get("type") == "Document_Version" and n.get("properties", {}).get("document_code") == doc_code:
                n["properties"]["is_current"] = False

        upsert_node(
            doc_node_id,
            document.get("document_name", doc_code),
            "Regulatory_Act",
            {"document_code": doc_code, "lifecycle_status": document.get("lifecycle_status", "ACTIVE")},
        )
        upsert_node(
            ver_node_id,
            f"{document.get('document_name', doc_code)} ({ver_num})",
            "Document_Version",
            {
                "document_code": doc_code,
                "version_number": ver_num,
                "official_amendment_number": version.get("official_amendment_number"),
                "content_hash": version.get("content_hash"),
                "effective_date": version.get("effective_date"),
                "is_current": True,
            },
        )
        upsert_node(auth_node_id, authority, "Government_Authority", {"jurisdiction": jurisdiction})
        upsert_node(jur_node_id, jurisdiction, "Jurisdiction", {"state": document.get("state")})
        upsert_node(ind_node_id, industry, "Applicable_Industry", {})

        # Core required relationships
        add_edge(doc_node_id, ver_node_id, "HAS_VERSION")
        add_edge(ver_node_id, auth_node_id, "ISSUED_BY")
        add_edge(ver_node_id, ind_node_id, "APPLIES_TO")
        add_edge(ver_node_id, jur_node_id, "APPLIES_IN")

        if previous_version:
            prev_ver_id = f"VER_{doc_code}_{previous_version['version_number']}"
            upsert_node(
                prev_ver_id,
                f"{document.get('document_name', doc_code)} ({previous_version['version_number']})",
                "Document_Version",
                {"document_code": doc_code, "version_number": previous_version["version_number"], "is_current": False},
            )
            add_edge(ver_node_id, prev_ver_id, "SUPERSEDES")

        affected_obligations: List[str] = []
        for ch in changes:
            sec_ref = ch.get("section_reference", "General")
            sec_slug = self._slug(sec_ref)
            sec_node_id = f"SEC_{doc_code}_{sec_slug}"
            ob_node_id = f"OB_{doc_code}_{sec_slug}"

            upsert_node(sec_node_id, sec_ref, "Section_Provision", {"document_code": doc_code, "review_required": True})
            upsert_node(
                ob_node_id,
                ch.get("impact_description") or f"Obligation under {sec_ref}",
                "Compliance_Obligation",
                {
                    "document_code": doc_code,
                    "review_required": True,
                    "last_affected_version": ver_num,
                    "change_category": ch.get("change_category"),
                },
            )
            add_edge(ver_node_id, sec_node_id, "AMENDS")
            add_edge(ver_node_id, ob_node_id, "AFFECTS")
            affected_obligations.append(ob_node_id)

        kg["generated_at"] = datetime.now(timezone.utc).isoformat()
        kg["nodes_count"] = len(nodes)
        kg["edges_count"] = len(edges)
        self.kg_path.parent.mkdir(parents=True, exist_ok=True)
        self.kg_path.write_text(json.dumps(kg, indent=2), encoding="utf-8")

        return {
            "document_code": doc_code,
            "version_number": ver_num,
            "nodes_count": len(nodes),
            "edges_count": len(edges),
            "affected_obligations": affected_obligations,
        }

    @staticmethod
    def _slug(val: str) -> str:
        return "".join(c if c.isalnum() else "_" for c in (val or "").lower()).strip("_") or "unknown"
