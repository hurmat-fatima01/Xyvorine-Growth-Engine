import asyncio
import logging
from dataclasses import dataclass
from typing import TypeVar

from google import genai
from google.genai import errors, types
from pydantic import BaseModel

from app.core.config import Settings
from app.core.errors import ServiceError

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

EMBED_BATCH_SIZE = 100
RETRYABLE_STATUS = {429, 500, 503, 504}
MAX_ATTEMPTS = 4


@dataclass
class Usage:
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    calls: int = 0

    def add(self, metadata: types.GenerateContentResponseUsageMetadata | None) -> None:
        self.calls += 1
        if metadata:
            self.input_tokens += metadata.prompt_token_count or 0
            # Thinking tokens are billed as output.
            self.output_tokens += (metadata.candidates_token_count or 0) + (
                metadata.thoughts_token_count or 0
            )

    def to_dict(self) -> dict:
        return {
            "model": self.model,
            "inputTokens": self.input_tokens,
            "outputTokens": self.output_tokens,
            "calls": self.calls,
        }


@dataclass
class Message:
    role: str  # "user" or "assistant"
    content: str


@dataclass
class EmbeddingResult:
    vectors: list[list[float]]
    usage: Usage


async def _with_retries(operation, description: str):
    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            return await operation()
        except errors.APIError as exc:
            retryable = exc.code in RETRYABLE_STATUS
            if not retryable or attempt == MAX_ATTEMPTS:
                logger.warning("Gemini %s failed with %s: %s", description, exc.code, exc.message)
                if exc.code == 429:
                    raise ServiceError(
                        429, "AI_RATE_LIMITED", "The AI provider is busy. Try again in a minute."
                    ) from exc
                raise ServiceError(
                    502, "AI_PROVIDER_ERROR", "The AI provider could not complete the request"
                ) from exc
            await asyncio.sleep(2**attempt)
    raise AssertionError("unreachable")


class GeminiClient:
    def __init__(self, settings: Settings) -> None:
        self._client = genai.Client(api_key=settings.gemini_api_key.get_secret_value())
        self.chat_model = settings.gemini_chat_model
        self.embedding_model = settings.gemini_embedding_model
        self.dimensions = settings.embedding_dimensions

    async def embed(self, texts: list[str], *, task_type: str) -> EmbeddingResult:
        usage = Usage(model=self.embedding_model)
        vectors: list[list[float]] = []
        for start in range(0, len(texts), EMBED_BATCH_SIZE):
            batch = texts[start : start + EMBED_BATCH_SIZE]
            response = await _with_retries(
                lambda batch=batch: self._client.aio.models.embed_content(
                    model=self.embedding_model,
                    contents=batch,
                    config=types.EmbedContentConfig(
                        task_type=task_type, output_dimensionality=self.dimensions
                    ),
                ),
                "embedding",
            )
            embeddings = response.embeddings or []
            if len(embeddings) != len(batch):
                raise ServiceError(
                    502, "AI_PROVIDER_ERROR", "The embedding response did not match the input"
                )
            vectors.extend(list(item.values or []) for item in embeddings)
            usage.calls += 1
        return EmbeddingResult(vectors=vectors, usage=usage)

    async def generate_structured(
        self,
        *,
        system: str,
        history: list[Message],
        prompt: str,
        schema: type[T],
        max_output_tokens: int = 8192,
    ) -> tuple[T, Usage]:
        usage = Usage(model=self.chat_model)
        contents = [
            types.Content(
                role="model" if message.role == "assistant" else "user",
                parts=[types.Part(text=message.content)],
            )
            for message in history
        ]
        contents.append(types.Content(role="user", parts=[types.Part(text=prompt)]))

        response = await _with_retries(
            lambda: self._client.aio.models.generate_content(
                model=self.chat_model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system,
                    response_mime_type="application/json",
                    response_schema=schema,
                    max_output_tokens=max_output_tokens,
                    temperature=0.2,
                    thinking_config=types.ThinkingConfig(thinking_level="low"),
                ),
            ),
            "generation",
        )
        usage.add(response.usage_metadata)

        parsed = response.parsed
        if not isinstance(parsed, schema):
            finish = response.candidates[0].finish_reason if response.candidates else None
            logger.warning("Gemini returned no parsable output (finish reason %s)", finish)
            raise ServiceError(
                502, "AI_PROVIDER_ERROR", "The AI provider returned an incomplete response"
            )
        return parsed, usage
