import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend import catalog_service as service


class Response:
    def __init__(self, payload):
        self.body = json.dumps(payload).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self, size=-1):
        return self.body[:size] if size >= 0 else self.body


def payload(rows):
    return {
        "metadata": [{"name": name} for name in ("main_id", "ra", "dec", "otype", "sp_type", "rvz_redshift", "nbref", "separation")],
        "data": rows,
    }


class CatalogServiceTests(unittest.TestCase):
    def setUp(self):
        with service._cache_lock:
            service._cache.clear()
            service._inflight.clear()

    def test_input_boundaries_and_nonfinite_values(self):
        self.assertEqual(service._validate(0, -90, 1.5, 300), (0, -90, 1.5, 300))
        self.assertEqual(service._validate(359.999, 90, 0.0001, 1)[3], 1)
        invalid = [
            (360, 0, 1, 1), (-0.1, 0, 1, 1), (0, 90.1, 1, 1),
            (0, 0, 0, 1), (0, 0, 1.5001, 1), (0, 0, 1, 301),
            (0, 0, 1, 0), (0, 0, 1, 1.5), (float("nan"), 0, 1, 1),
            (0, float("inf"), 1, 1), (0, 0, float("inf"), 1),
            (True, 0, 1, 1), (0, 0, 1, True),
        ]
        with patch.object(service, "urlopen") as request:
            for values in invalid:
                with self.subTest(values=values), self.assertRaises(ValueError):
                    service.query_region(*values)
            request.assert_not_called()

    def test_candidate_and_unknown_types_remain_unclassified(self):
        self.assertEqual(service._classify("G")[0], "galaxy")
        for code in ("G?", "Q?", "V*?", "not-a-real-type"):
            with self.subTest(code=code):
                category, subtype = service._classify(code)
                self.assertEqual(category, "other")
                self.assertIn(code, subtype)
        self.assertEqual(service._classify("GiC")[1], "星系团方向的星系")

    def test_nulls_remain_missing_and_cache_prevents_repeat_fetch(self):
        data = payload([["TEST object", 12.5, -30, "G?", None, None, None, 0.02]])
        with patch.object(service, "urlopen", return_value=Response(data)) as request:
            first = service.query_region(12.5, -30, 0.2, 80)
            first["objects"][0]["name"] = "caller changed this"
            second = service.query_region(12.5, -30, 0.2, 80)
            self.assertEqual(request.call_count, 1)
            self.assertEqual(request.call_args.kwargs["timeout"], 12)
            self.assertFalse(first["cached"])
            self.assertTrue(second["cached"])
            obj = second["objects"][0]
            self.assertEqual(obj["name"], "TEST object")
            self.assertIsNone(obj["redshift"])
            self.assertIsNone(obj["references"])
            self.assertIsNone(obj["spectralType"])
            self.assertEqual(obj["category"], "other")

    def test_upstream_failure_is_not_cached_as_empty_success(self):
        with patch.object(service, "urlopen", side_effect=TimeoutError("timeout")) as request:
            for _ in range(2):
                with self.assertRaises(service.CatalogServiceError):
                    service.query_region(10, 20, 0.2)
            self.assertEqual(request.call_count, 2)

    def test_zero_and_negative_redshift_are_not_treated_as_missing(self):
        data = payload([
            ["zero", 12, 0, "*", "A0", 0, 0, 0],
            ["blue", 12.1, 0, "*", None, -0.0001, 4, 0.1],
        ])
        with patch.object(service, "urlopen", return_value=Response(data)):
            result = service.query_region(12, 0, 0.2)
        self.assertEqual(result["objects"][0]["redshift"], 0)
        self.assertEqual(result["objects"][0]["references"], 0)
        self.assertEqual(result["objects"][1]["redshift"], -0.0001)


if __name__ == "__main__":
    unittest.main()
