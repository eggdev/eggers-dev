#!/usr/bin/env python3
"""Unit tests for voice_gate.py (stdlib unittest only)."""

from __future__ import annotations

import http.server
import importlib.util
import json
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
_SPEC = importlib.util.spec_from_file_location("voice_gate", SCRIPT_DIR / "voice_gate.py")
assert _SPEC is not None and _SPEC.loader is not None
voice_gate = importlib.util.module_from_spec(_SPEC)
sys.modules["voice_gate"] = voice_gate
_SPEC.loader.exec_module(voice_gate)


class VoiceGateTests(unittest.TestCase):
    def test_clean_brendan_copy_passes(self) -> None:
        draft = (
            "I built UpCredit from scratch at LV Collective, reaching 90% adoption across "
            "3 properties and roughly $10K/mo in recurring profit. At Bar Savvy I still ship "
            "production code across 500+ users and 3M+ processed receipts. Happy to trade notes "
            "on how we wired the deterministic verification checks if useful."
        )
        findings = voice_gate.check_text(draft, surface="email")
        self.assertEqual(findings, [])

    def test_catches_slop_vocabulary_contrasts_and_em_dash(self) -> None:
        draft = (
            "I am thrilled to leverage cutting-edge AI — it's not just a tool, but a "
            "paradigm shift, highlighting my proven track record."
        )
        findings = voice_gate.check_text(draft, surface="email")
        rules = {f.rule for f in findings}
        self.assertIn("em-dash", rules)
        self.assertIn("binary-contrast", rules)
        self.assertIn("filler", rules)
        self.assertIn("trailing-ing", rules)
        self.assertIn("ai-vocab", rules)

    def test_source_exemption_preserves_quoted_terms(self) -> None:
        draft = 'The RFP calls this a "robust" workflow for Bar Savvy.'
        with_source = voice_gate.check_text(
            draft,
            surface="email",
            sources=['RFP section 4: requires a robust workflow'],
        )
        self.assertEqual(with_source, [])

        without_source = voice_gate.check_text(draft, surface="email")
        self.assertTrue(any(f.rule == "ai-vocab" and f.match.lower() == "robust" for f in without_source))

    def test_public_chat_allows_exact_fit_headers(self) -> None:
        draft = "Partial fit — clarify gaps first.\n\nMatched 4 TypeScript projects. Missing Rust."
        findings = voice_gate.check_text(draft, surface="public-chat")
        self.assertEqual([f for f in findings if f.rule == "em-dash"], [])

    def test_resume_rules_and_roman_numeral_exemption(self) -> None:
        bad = "Responsible for leading our checkout rewrite. I shipped 50K+ orders."
        findings = voice_gate.check_text(bad, surface="resume-bullet")
        rules = {f.rule for f in findings}
        self.assertIn("resume-weak-opener", rules)
        self.assertIn("resume-first-person", rules)

        roman = "Promoted from Software Engineer I to Senior Software Engineer."
        roman_findings = voice_gate.check_text(roman, surface="resume-bullet")
        self.assertEqual(roman_findings, [])

    def test_claimed_soft_skill_and_x_hashtags(self) -> None:
        draft = "As a low-ego engineer, I ship fast. #AI #BuildInPublic"
        findings = voice_gate.check_text(draft, surface="x-post")
        rules = {f.rule for f in findings}
        self.assertIn("claimed-soft-skill", rules)
        self.assertIn("x-hashtag", rules)

    def test_custom_profile_avoid_and_learn_cli(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            vdir = Path(tmp)
            script = str(SCRIPT_DIR / "voice_gate.py")

            r1 = subprocess.run(
                [
                    sys.executable,
                    script,
                    "--voice-dir",
                    str(vdir),
                    "learn",
                    "--kind",
                    "avoid",
                    "--phrase",
                    "circle back",
                    "--replace",
                    "follow up",
                    "--note",
                    "sounds corporate",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(r1.returncode, 0, r1.stderr)

            r2 = subprocess.run(
                [
                    sys.executable,
                    script,
                    "--voice-dir",
                    str(vdir),
                    "check",
                    "--surface",
                    "email",
                    "--json",
                    "--text",
                    "Let us circle back next Tuesday.",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(r2.returncode, 1)
            report = json.loads(r2.stdout)
            self.assertFalse(report["ok"])
            self.assertTrue(any(f["rule"] == "custom-avoid" for f in report["findings"]))

            r3 = subprocess.run(
                [
                    sys.executable,
                    script,
                    "--voice-dir",
                    str(vdir),
                    "learn",
                    "--kind",
                    "exemplar",
                    "--surface",
                    "email,cover-letter",
                    "--label",
                    "test sample",
                    "--text",
                    "Back in March, I spun up a Hermes Agent. Loved it.",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(r3.returncode, 0, r3.stderr)

            r4 = subprocess.run(
                [
                    sys.executable,
                    script,
                    "--voice-dir",
                    str(vdir),
                    "brief",
                    "--surface",
                    "email",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(r4.returncode, 0, r4.stderr)
            self.assertIn("circle back", r4.stdout)
            self.assertIn("Back in March", r4.stdout)

    def test_resume_stacked_participial_tails_and_across_warnings(self) -> None:
        draft = "\n".join(
            [
                "• Built Bar Savvy across auth and billing, serving 500+ users",
                "• Owned Score Strip across regular season and playoffs, supporting 1M+ DAU",
                "• Shipped UpCredit across three properties, creating $10K/mo recurring profit",
                "• Led League Pass checkout across five engineers and seven teams",
            ]
        )
        findings = voice_gate.check_text(draft, surface="resume")
        rules = {f.rule for f in findings}
        self.assertIn("stacked-participial-tails", rules)
        self.assertIn("across-repetition", rules)

    def test_pangram_strict_human_gate_and_fail_closed_http(self) -> None:
        state = {"mode": "human", "polls": 0}

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, fmt: str, *args: object) -> None:
                del fmt, args

            def do_POST(self) -> None:
                received_key = self.headers.get("x-api-key") or ""
                if received_key != "test-key":
                    self.send_response(401)
                    self.end_headers()
                    self.wfile.write(b'{"error":"unauthorized"}')
                    return
                mode = state["mode"]
                if mode == "402":
                    self.send_response(402)
                    self.end_headers()
                    echoed = f'{{"detail":"Insufficient credits for key {received_key}"}}'.encode(
                        "utf-8"
                    )
                    self.wfile.write(echoed)
                    return
                if mode == "stage_failed":
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(
                        json.dumps(
                            {
                                "stage": "STAGE_FAILED",
                                "fraction_human": 1.0,
                                "fraction_ai_assisted": 0.0,
                                "fraction_ai": 0.0,
                                "num_ai_segments": 0,
                                "num_ai_assisted_segments": 0,
                                "windows": [{"text": "Shipped UpCredit.", "label": "Human"}],
                            }
                        ).encode("utf-8")
                    )
                    return
                if mode == "incomplete":
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(b'{"fraction_human":1.0}')
                    return
                if mode == "near_one":
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(
                        json.dumps(
                            {
                                "fraction_human": 0.9999995,
                                "fraction_ai_assisted": 0.0,
                                "fraction_ai": 0.0000005,
                                "num_ai_segments": 0,
                                "num_ai_assisted_segments": 0,
                                "windows": [{"text": "Shipped UpCredit.", "label": "Human"}],
                            }
                        ).encode("utf-8")
                    )
                    return
                if mode == "echo_key_200":
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(
                        json.dumps(
                            {
                                "headline": f"Fully Human Written ({received_key})",
                                "prediction_short": f"Human {received_key}",
                                "fraction_human": 1.0,
                                "fraction_ai_assisted": 0.0,
                                "fraction_ai": 0.0,
                                "num_ai_segments": 0,
                                "num_ai_assisted_segments": 0,
                                "windows": [{"text": "Shipped UpCredit.", "label": "Human"}],
                            }
                        ).encode("utf-8")
                    )
                    return
                if mode == "async":
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(b'{"task_id":"t-123"}')
                    return
                payload = (
                    {
                        "headline": "Fully Human Written",
                        "prediction_short": "Human",
                        "fraction_human": 1.0,
                        "fraction_ai_assisted": 0.0,
                        "fraction_ai": 0.0,
                        "num_ai_segments": 0,
                        "num_ai_assisted_segments": 0,
                        "windows": [
                            {
                                "text": "Shipped UpCredit.",
                                "label": "Human",
                                "ai_assistance_score": 0.02,
                            }
                        ],
                    }
                    if mode == "human"
                    else {
                        "headline": "AI Assisted",
                        "prediction_short": "Mixed",
                        "fraction_human": 0.75,
                        "fraction_ai_assisted": 0.25,
                        "fraction_ai": 0.0,
                        "num_ai_segments": 0,
                        "num_ai_assisted_segments": 1,
                        "windows": [
                            {
                                "text": "Architected platform across five services, enabling scale.",
                                "label": "Moderately AI-assisted",
                                "ai_assistance_score": 0.61,
                            }
                        ],
                    }
                )
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(payload).encode("utf-8"))

            def do_GET(self) -> None:
                state["polls"] = int(state["polls"]) + 1
                payload = (
                    {"task_id": "t-123", "stage": "STAGE_RUNNING"}
                    if int(state["polls"]) < 2
                    else {
                        "task_id": "t-123",
                        "stage": "STAGE_SUCCESS",
                        "headline": "Fully Human Written",
                        "fraction_human": 1.0,
                        "fraction_ai_assisted": 0.0,
                        "fraction_ai": 0.0,
                        "num_ai_segments": 0,
                        "num_ai_assisted_segments": 0,
                        "windows": [{"text": "Shipped UpCredit.", "label": "Human"}],
                    }
                )
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(payload).encode("utf-8"))

        server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{port}/v3"
            _, clean_findings = voice_gate.check_pangram(
                "Shipped UpCredit.", api_key="test-key", url=url
            )
            self.assertEqual(clean_findings, [])

            state["mode"] = "mixed"
            _, mixed_findings = voice_gate.check_pangram(
                "Architected platform.", api_key="test-key", url=url
            )
            self.assertEqual(len(mixed_findings), 1)
            self.assertEqual(mixed_findings[0].rule, "pangram-human-gate")
            self.assertIn("Moderately AI-assisted", mixed_findings[0].message)

            state["mode"] = "402"
            _, credit_findings = voice_gate.check_pangram(
                "Shipped UpCredit.", api_key="test-key", url=url
            )
            self.assertEqual(len(credit_findings), 1)
            self.assertEqual(credit_findings[0].rule, "pangram-unavailable")
            self.assertIn("402", credit_findings[0].message)
            self.assertNotIn("test-key", credit_findings[0].message)
            self.assertNotIn("test-key", credit_findings[0].match)

            state["mode"] = "stage_failed"
            _, failed_findings = voice_gate.check_pangram(
                "Shipped UpCredit.", api_key="test-key", url=url
            )
            self.assertEqual(len(failed_findings), 1)
            self.assertEqual(failed_findings[0].match, "STAGE_FAILED")

            state["mode"] = "incomplete"
            _, incomplete_findings = voice_gate.check_pangram(
                "Shipped UpCredit.", api_key="test-key", url=url
            )
            self.assertEqual(len(incomplete_findings), 1)
            self.assertEqual(incomplete_findings[0].match, "invalid-shape")

            state["mode"] = "near_one"
            _, near_one_findings = voice_gate.check_pangram(
                "Shipped UpCredit.", api_key="test-key", url=url
            )
            self.assertEqual(len(near_one_findings), 1)
            self.assertEqual(near_one_findings[0].rule, "pangram-human-gate")

            ok_seg, seg_findings = voice_gate.evaluate_pangram_payload(
                {
                    "fraction_human": 1.0,
                    "fraction_ai_assisted": 0.0,
                    "fraction_ai": 0.0,
                    "num_ai_segments": 0.5,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human"}],
                }
            )
            self.assertFalse(ok_seg)
            self.assertEqual(seg_findings[0].match, "invalid-shape")

            ok_stage, stage_findings = voice_gate.evaluate_pangram_payload(
                {
                    "stage": False,
                    "fraction_human": 1.0,
                    "fraction_ai_assisted": 0.0,
                    "fraction_ai": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human"}],
                }
            )
            self.assertFalse(ok_stage)
            self.assertEqual(stage_findings[0].match, "invalid-shape")

            for bad_payload in (
                {
                    "stage": None,
                    "fraction_human": 1.0,
                    "fraction_ai_assisted": 0.0,
                    "fraction_ai": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human"}],
                },
                {
                    "fraction_human": 1.0,
                    "fraction_ai_assisted": 0.0,
                    "fraction_ai": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [
                        {"text": "Shipped UpCredit.", "label": "Human", "is_humanized": None}
                    ],
                },
                {
                    "fraction_human": 10**310,
                    "fraction_ai_assisted": 0.0,
                    "fraction_ai": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human"}],
                },
            ):
                ok_bad, bad_findings = voice_gate.evaluate_pangram_payload(bad_payload)
                self.assertFalse(ok_bad)
                self.assertEqual(bad_findings[0].match, "invalid-shape")

            state["mode"] = "echo_key_200"
            redacted_payload, _ = voice_gate.check_pangram(
                "Shipped UpCredit.", api_key="test-key", url=url
            )
            self.assertNotIn("test-key", json.dumps(redacted_payload))

            _, file_url_findings = voice_gate.check_pangram(
                "Shipped UpCredit.", api_key="test-key", url="file:///etc/passwd"
            )
            self.assertEqual(len(file_url_findings), 1)
            self.assertEqual(file_url_findings[0].match, "network-error")

            state["mode"] = "async"
            state["polls"] = 0
            task_url = f"http://127.0.0.1:{port}/task"
            _, async_findings = voice_gate.check_pangram(
                "Shipped UpCredit.", api_key="test-key", url=task_url, poll_interval=0.01
            )
            self.assertEqual(async_findings, [])

            ok_f32, f32_findings = voice_gate.evaluate_pangram_payload(
                {
                    "stage": "STAGE_SUCCESS",
                    "headline": "Human Written",
                    "fraction_human": 1.0,
                    "fraction_ai": 9.600061190440101e-9,
                    "fraction_ai_assisted": 1.1029087719284192e-39,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human Written"}],
                }
            )
            self.assertTrue(ok_f32)
            self.assertEqual(f32_findings, [])

            ok_exact, _ = voice_gate.evaluate_pangram_payload(
                {
                    "headline": "Human Written",
                    "fraction_human": 1.0,
                    "fraction_ai": 2.0**-25,
                    "fraction_ai_assisted": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human Written"}],
                }
            )
            self.assertTrue(ok_exact)

            ok_next_ulp, _ = voice_gate.evaluate_pangram_payload(
                {
                    "headline": "Human Written",
                    "fraction_human": 1.0,
                    "fraction_ai": 2.0**-25 + 2.0**-77,
                    "fraction_ai_assisted": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human Written"}],
                }
            )
            self.assertFalse(ok_next_ulp)

            ok_cancelled_score, cancelled_findings = voice_gate.evaluate_pangram_payload(
                {
                    "status": "cancelled",
                    "headline": "Human Written",
                    "fraction_human": 1.0,
                    "fraction_ai": 0.0,
                    "fraction_ai_assisted": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human Written"}],
                }
            )
            self.assertFalse(ok_cancelled_score)
            self.assertEqual(cancelled_findings[0].match, "invalid-shape")

            ok_inconsistent, inconsistent_findings = voice_gate.evaluate_pangram_payload(
                {
                    "headline": "Human Written",
                    "fraction_human": 1.0,
                    "fraction_ai": 6e-8,
                    "fraction_ai_assisted": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human Written"}],
                }
            )
            self.assertFalse(ok_inconsistent)
            self.assertEqual(inconsistent_findings[0].rule, "pangram-human-gate")

            ok_neg, _ = voice_gate.evaluate_pangram_payload(
                {
                    "headline": "Human Written",
                    "fraction_human": 1.0,
                    "fraction_ai": -1e-12,
                    "fraction_ai_assisted": 0.0,
                    "num_ai_segments": 0,
                    "num_ai_assisted_segments": 0,
                    "windows": [{"text": "Shipped UpCredit.", "label": "Human Written"}],
                }
            )
            self.assertFalse(ok_neg)
        finally:
            server.shutdown()
            server.server_close()

    def test_pangram_bulk_api_and_cli_redaction(self) -> None:
        bulk_state = {"polls": 0, "mode": "ok", "posted": None}

        class BulkHandler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: object) -> None:
                return

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", "0"))
                bulk_state["posted"] = json.loads(self.rfile.read(length).decode("utf-8"))
                if bulk_state["mode"] == "null_status":
                    self._write(200, {"bulk_id": "blk_42", "status": None})
                    return
                if bulk_state["mode"] == "post_failed_items":
                    self._write(
                        200,
                        {"bulk_id": "blk_42", "status": "queued", "failed_items": [{"index": 0}]},
                    )
                    return
                self._write(200, {"bulk_id": "blk_42", "status": "queued"})

            def do_GET(self) -> None:
                if self.path == "/bulk/blk_42":
                    bulk_state["polls"] += 1
                    if bulk_state["mode"] == "poll_stage_failed":
                        self._write(
                            200,
                            {"bulk_id": "blk_42", "status": "completed", "stage": "STAGE_FAILED"},
                        )
                        return
                    if bulk_state["mode"] == "running_failed_count" and bulk_state["polls"] == 1:
                        self._write(200, {"bulk_id": "blk_42", "status": "running", "failed": 1})
                        return
                    if bulk_state["mode"] == "poll_partial" and bulk_state["polls"] == 1:
                        self._write(200, {"bulk_id": "blk_42", "status": "partial"})
                        return
                    if bulk_state["polls"] < 2:
                        self._write(200, {"bulk_id": "blk_42", "status": "running"})
                    else:
                        self._write(
                            200,
                            {
                                "bulk_id": "blk_42",
                                "status": "succeeded",
                                "total_items": 2,
                                "succeeded": 2,
                                "failed": 0,
                            },
                        )
                    return
                if self.path.startswith("/bulk/blk_42/results"):
                    if bulk_state["mode"] == "null_failed_items":
                        self._write(200, {"bulk_id": "blk_42", "items": [], "failed_items": None})
                        return
                    if bulk_state["mode"] in (
                        "mismatched_index",
                        "item_cancelled",
                        "item_wrapper_failed_count",
                    ):
                        valid_score = {
                            "stage": "STAGE_SUCCESS",
                            "headline": "Human Written",
                            "fraction_human": 1.0,
                            "fraction_ai": 0.0,
                            "fraction_ai_assisted": 0.0,
                            "num_ai_segments": 0,
                            "num_ai_assisted_segments": 0,
                            "windows": [{"text": "Shipped UpCredit.", "label": "Human Written"}],
                        }
                        if bulk_state["mode"] == "mismatched_index":
                            items = [
                                {"index": 0, "id": "doc-a", "result": valid_score},
                                {"index": 0, "id": "doc-b", "result": valid_score},
                            ]
                        elif bulk_state["mode"] == "item_wrapper_failed_count":
                            items = [
                                {"index": 0, "id": "doc-a", "failed": 1, "result": valid_score},
                                {"index": 1, "id": "doc-b", "result": valid_score},
                            ]
                        else:
                            items = [
                                {
                                    "index": 0,
                                    "id": "doc-a",
                                    "status": "cancelled",
                                    "result": valid_score,
                                },
                                {"index": 1, "id": "doc-b", "result": valid_score},
                            ]
                        self._write(200, {"bulk_id": "blk_42", "items": items, "failed_items": []})
                        return
                    if bulk_state["mode"] == "failed_item":
                        self._write(
                            200,
                            {
                                "bulk_id": "blk_42",
                                "items": [],
                                "failed_items": [{"index": 0, "error": "secret-bulk-key"}],
                            },
                        )
                        return
                    self._write(
                        200,
                        {
                            "bulk_id": "blk_42",
                            "offset": 0,
                            "limit": 100,
                            "total_items": 2,
                            "items": [
                                {
                                    "index": 0,
                                    "id": "doc-a",
                                    "stage": "STAGE_SUCCESS",
                                    "error": None,
                                    "result": {
                                        "stage": "STAGE_SUCCESS",
                                        "headline": "Human Written secret-bulk-key",
                                        "fraction_human": 1.0,
                                        "fraction_ai": 1.26e-37,
                                        "fraction_ai_assisted": 0.0,
                                        "num_ai_segments": 0,
                                        "num_ai_assisted_segments": 0,
                                        "windows": [
                                            {"text": "Shipped UpCredit.", "label": "Human Written"}
                                        ],
                                    },
                                },
                                {
                                    "index": 1,
                                    "id": None,
                                    "stage": "STAGE_SUCCESS",
                                    "error": None,
                                    "result": {
                                        "stage": "STAGE_SUCCESS",
                                        "headline": "AI Detected",
                                        "fraction_human": 0.4,
                                        "fraction_ai": 0.6,
                                        "fraction_ai_assisted": 0.0,
                                        "num_ai_segments": 1,
                                        "num_ai_assisted_segments": 0,
                                        "windows": [
                                            {"text": "Designs and ships...", "label": "AI-Generated"}
                                        ],
                                    },
                                },
                            ],
                            "failed_items": [],
                        },
                    )
                    return
                self._write(404, {"error": "not found"})

            def _write(self, code: int, body: dict) -> None:
                raw = json.dumps(body).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), BulkHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        bulk_url = f"http://127.0.0.1:{port}/bulk"
        try:
            payloads, item_findings, batch_findings = voice_gate.check_pangram_bulk(
                [("doc-a", "Shipped UpCredit."), ("doc-b", "Designs and ships...")],
                api_key="secret-bulk-key",
                url=bulk_url,
                poll_interval=0.01,
            )
            self.assertEqual(batch_findings, [])
            assert payloads is not None
            self.assertEqual(item_findings["doc-a"], [])
            self.assertEqual(len(item_findings["doc-b"]), 1)
            self.assertNotIn("secret-bulk-key", json.dumps(payloads))

            bulk_state["polls"] = 0
            bulk_state["mode"] = "failed_item"
            payloads_err, _, batch_err = voice_gate.check_pangram_bulk(
                [("doc-a", "Shipped UpCredit."), ("doc-b", "Designs and ships...")],
                api_key="secret-bulk-key",
                url=bulk_url,
                poll_interval=0.01,
            )
            self.assertIsNone(payloads_err)
            self.assertEqual(len(batch_err), 1)
            self.assertNotIn("secret-bulk-key", json.dumps([voice_gate.asdict(f) for f in batch_err]))

            for err_mode in (
                "null_status",
                "poll_stage_failed",
                "running_failed_count",
                "null_failed_items",
                "mismatched_index",
                "item_cancelled",
                "post_failed_items",
                "item_wrapper_failed_count",
                "poll_partial",
            ):
                bulk_state["polls"] = 0
                bulk_state["mode"] = err_mode
                p_bad, _, b_bad = voice_gate.check_pangram_bulk(
                    [("doc-a", "Shipped UpCredit."), ("doc-b", "Designs and ships...")],
                    api_key="secret-bulk-key",
                    url=bulk_url,
                    poll_interval=0.01,
                )
                self.assertIsNone(p_bad, err_mode)
                self.assertEqual(len(b_bad), 1, err_mode)
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
