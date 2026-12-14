import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.routing import APIRoute

from api.main import app, require_models_token


class ModelsApiAuthTests(unittest.TestCase):
    def test_requires_a_configured_token(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(HTTPException) as error:
                require_models_token("any-token")

        self.assertEqual(error.exception.status_code, 503)

    def test_rejects_missing_or_incorrect_token(self) -> None:
        with patch.dict(os.environ, {"MODELS_API_TOKEN": "configured-token"}, clear=True):
            for supplied_token in (None, "incorrect-token"):
                with self.subTest(supplied_token=supplied_token):
                    with self.assertRaises(HTTPException) as error:
                        require_models_token(supplied_token)

                    self.assertEqual(error.exception.status_code, 401)

    def test_accepts_the_configured_token(self) -> None:
        with patch.dict(os.environ, {"MODELS_API_TOKEN": "configured-token"}, clear=True):
            self.assertIsNone(require_models_token("configured-token"))

    def test_model_routes_require_token_but_health_check_does_not(self) -> None:
        routes = {
            route.path: route
            for route in app.routes
            if isinstance(route, APIRoute)
        }
        protected_paths = (
            "/v1/models/delay-risk/metrics",
            "/v1/predictions/delay-risk",
            "/v1/recommendations/routes",
            "/v1/recommendations/destinations",
        )

        for path in protected_paths:
            with self.subTest(path=path):
                self.assertIn(
                    require_models_token,
                    [dependency.call for dependency in routes[path].dependant.dependencies],
                )

        health_dependencies = [
            dependency.call
            for dependency in routes["/health"].dependant.dependencies
        ]
        self.assertNotIn(require_models_token, health_dependencies)


if __name__ == "__main__":
    unittest.main()
