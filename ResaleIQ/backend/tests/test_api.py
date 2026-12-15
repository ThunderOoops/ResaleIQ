import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import app


class ResaleIQApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_health_and_analytics_use_real_artifacts(self):
        health = self.client.get("/api/health")
        analytics = self.client.get("/api/analytics")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.json()["model_available"])
        self.assertEqual(analytics.status_code, 200)
        self.assertGreater(analytics.json()["total_records"], 0)
        self.assertIn("not INR", analytics.json()["unit"])

    def test_brands_catalog_and_filtered_records(self):
        brands = self.client.get("/api/brands").json()["brands"]
        self.assertIn("samsung", brands)
        catalog = self.client.get("/api/models?brand=vivo&limit=2")
        self.assertEqual(catalog.status_code, 200)
        self.assertFalse(catalog.json()["prediction_linkage"])
        records = self.client.get("/api/dataset?brand=samsung&min_ram=4&limit=3")
        self.assertEqual(records.status_code, 200)
        self.assertLessEqual(len(records.json()["records"]), 3)
        self.assertTrue(all(row["device_brand"] == "samsung" for row in records.json()["records"]))

    def test_model_info_and_distribution(self):
        info = self.client.get("/api/model-info").json()
        self.assertTrue(info["model_name"])
        self.assertTrue(info["evaluation_points"])
        self.assertTrue(info["feature_importance"])
        self.assertEqual(len(self.client.get("/api/analytics/distributions").json()["distribution"]), 20)
        correlation = self.client.get("/api/analytics/correlation")
        self.assertEqual(correlation.status_code, 200)
        self.assertEqual(len(correlation.json()["features"]), len(correlation.json()["values"]))

    def test_valid_prediction_uses_normalized_unit(self):
        response = self.client.post(
            "/api/predict",
            json={"device_brand": "samsung", "os": "android", "screen_size": 15, "four_g": "yes", "five_g": "no", "ram": 4, "internal_memory": 64, "battery": 3000, "release_year": 2018, "days_used": 300},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertGreater(response.json()["predicted_value"], 0)
        self.assertIn("normalized", response.json()["unit"])
        self.assertNotIn("INR", response.json()["unit"])

    def test_prediction_includes_tier_percentile_and_warnings(self):
        body = self.client.post("/api/predict", json={"device_brand": "apple", "ram": 4, "internal_memory": 64, "release_year": 2024, "screen_size": 6.1}).json()
        self.assertIn(body["tier"], {"Budget", "Mid-range", "Premium"})
        self.assertTrue(0 <= body["percentile"] <= 100)
        self.assertLessEqual(body["band_low_percentile"], body["band_high_percentile"])
        self.assertGreaterEqual(len(body["warnings"]), 2)  # 2024 release + inch-sized screen

    def test_cors_allows_configured_origin_only(self):
        ok = self.client.options("/api/predict", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"})
        bad = self.client.options("/api/predict", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
        self.assertEqual(ok.headers.get("access-control-allow-origin"), "http://localhost:5173")
        self.assertIsNone(bad.headers.get("access-control-allow-origin"))

    def test_invalid_missing_range_and_unknown_inputs(self):
        for payload in [{}, {"screen_size": -1}, {"unknown_field": 1}]:
            with self.subTest(payload=payload):
                self.assertEqual(self.client.post("/api/predict", json=payload).status_code, 422)

    def test_missing_model_returns_service_unavailable(self):
        with patch("backend.main._model", side_effect=FileNotFoundError("missing model")):
            response = self.client.post("/api/predict", json={"days_used": 30})
        self.assertEqual(response.status_code, 503)


if __name__ == "__main__":
    unittest.main()
