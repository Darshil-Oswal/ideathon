"""One-time offline Marathi MP3 voice generator for Tab 3 Farmer UX demos.

Tries `edge-tts` (voice `mr-IN-AarohiNeural`) first, then falls back to `gTTS(lang='mr')`.
If both fail (e.g., offline environment or rate limit), prints a clear note and exits 0
so the web build is never blocked.

Run from repo root:
    .venv\\Scripts\\python.exe python_ml\\generate_marathi_audio.py
"""

from __future__ import annotations

import asyncio
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = REPO_ROOT / "web_app" / "public" / "audio"
VOICE = "mr-IN-AarohiNeural"

CLIPS: dict[str, str] = {
    "normal": (
        "नमस्कार! तुमच्या बागेतील विभाग दोन मधील सर्व ठिबक ड्रीपर सुरळीत चालू आहेत. "
        "पाण्याचा दाब आणि प्रवाह सामान्य आहे."
    ),
    "voltage_sag": (
        "नमस्कार! विभाग दोन मधील ड्रीपर चोक नाहीत, पण वीज दाब कमी झाल्यामुळे मुख्य प्रेशर कमी आहे. "
        "कृपया मोटर आणि सप्लाय तपासा."
    ),
    "early_clog": (
        "नमस्कार! तुमच्या बागेतील विभाग दोन मधील ठिबक ड्रीपर सुमारे दहा टक्के चोक होत आहेत. "
        "कृपया आज सिंचनानंतर विभाग दोन चा फ्लश व्हॉल्व्ह पाच मिनिटे उघडून लाईन धुवा. "
        "फ्लशिंग केल्यावर एक दाबा."
    ),
    "mixed_clog_leak": (
        "नमस्कार! सावधानता सूचना. विभाग दोन मध्ये सुमारे दहा टक्के चोक आणि त्याच वेळी लॅटरल गळती आढळली आहे. "
        "कृपया पाईपलाईन तपासा आणि त्यानंतर लाईन फ्लश करा. काम झाल्यावर एक दाबा."
    ),
    "dirty_filter": (
        "नमस्कार! विभाग दोन मधील ड्रीपर चोक नाहीत, पण मुख्य दाब कमी आहे. "
        "कृपया स्क्रीन किंवा डिस्क फिल्टर उघडून स्वच्छ करा."
    ),
    "pc_gate": (
        "नमस्कार! मुख्य लाईनवरील दाब शून्य पॉईंट सहा बार पेक्षा कमी आहे. "
        "योग्य तपासणीसाठी कृपया पंप, फिल्टर आणि वीज सप्लाय तपासा."
    ),
}


async def generate_with_edge_tts(key: str, text: str, out_path: Path) -> None:
    import edge_tts

    communicate = edge_tts.Communicate(text=text, voice=VOICE, rate="-4%")
    await communicate.save(str(out_path))


def generate_with_gtts(key: str, text: str, out_path: Path) -> None:
    from gtts import gTTS

    tts = gTTS(text=text, lang="mr")
    tts.save(str(out_path))


async def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    used_tool: list[str] = []

    try:
        import edge_tts  # noqa: F401
        has_edge = True
    except ImportError:
        has_edge = False

    try:
        import gtts  # noqa: F401
        has_gtts = True
    except ImportError:
        has_gtts = False

    if not has_edge and not has_gtts:
        print("NOTE: Neither edge-tts nor gTTS is installed in .venv. Skipping MP3 generation.")
        return 0

    generated = 0
    for key, text in CLIPS.items():
        out_path = OUT_DIR / f"{key}.mp3"
        ok = False

        if has_edge:
            try:
                await generate_with_edge_tts(key, text, out_path)
                if out_path.exists() and out_path.stat().st_size > 1000:
                    print(f"[OK] edge-tts ({VOICE}) -> {out_path.name} ({out_path.stat().st_size:,} bytes)")
                    used_tool.append(f"edge-tts:{VOICE}")
                    generated += 1
                    ok = True
            except Exception as exc:
                print(f"[WARN] edge-tts failed for {key}: {exc}")

        if not ok and has_gtts:
            try:
                generate_with_gtts(key, text, out_path)
                if out_path.exists() and out_path.stat().st_size > 1000:
                    print(f"[OK] gTTS (mr) -> {out_path.name} ({out_path.stat().st_size:,} bytes)")
                    used_tool.append("gTTS:mr")
                    generated += 1
                    ok = True
            except Exception as exc:
                print(f"[WARN] gTTS failed for {key}: {exc}")

        if not ok:
            print(f"[SKIP] Could not generate {out_path.name} (offline or service blocked).")

    unique_tools = sorted(set(used_tool))
    print(f"\nGenerated {generated}/{len(CLIPS)} Marathi MP3 clips into {OUT_DIR}")
    if unique_tools:
        print(f"Tools used: {', '.join(unique_tools)}")
    else:
        print("NOTE: No MP3 files generated (browser TTS fallback will remain active).")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
