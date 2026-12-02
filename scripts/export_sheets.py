import json
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


def load_spec_from_ts(root: Path) -> dict:
    js = """
    import { SHEET_LAYOUT } from './src/scanner/sheetLayout.ts';
    import { SPECIES_LIST } from './src/domain/species.ts';
    console.log(JSON.stringify({ layout: SHEET_LAYOUT, species: SPECIES_LIST }));
    """
    res = subprocess.run(
        ["node", "--input-type=module", "-e", js],
        cwd=root,
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(res.stdout)


def draw_marker(draw: ImageDraw.ImageDraw, cx: float, cy: float, size: float, mod_ratio: int) -> None:
    mod = size / mod_ratio
    x0, y0 = cx - size / 2, cy - size / 2
    draw.rectangle([x0, y0, x0 + size, y0 + size], fill=(15, 18, 22, 255))
    draw.rectangle([x0 + mod, y0 + mod, x0 + size - mod, y0 + size - mod], fill=(255, 255, 255, 255))
    draw.rectangle([x0 + 2 * mod, y0 + 2 * mod, x0 + size - 2 * mod, y0 + size - 2 * mod], fill=(15, 18, 22, 255))


def get_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in (
        "C:/Windows/Fonts/msjhbd.ttc",
        "C:/Windows/Fonts/msjh.ttc",
        "C:/Windows/Fonts/mingliu.ttc",
    ):
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    data = load_spec_from_ts(root)
    layout = data["layout"]
    pp = layout["printPage"]
    qg = pp["quadGrid"]
    w, h = pp["width"], pp["height"]

    out_dir = root / "public" / "sheets"
    out_dir.mkdir(parents=True, exist_ok=True)
    # Remove legacy single-creature sheets
    for old in out_dir.glob("sheet-*.png"):
        old.unlink()

    title_font = get_font(40)
    sub_font = get_font(22)
    label_font = get_font(32)
    foot_font = get_font(22)

    species = data["species"]
    page_titles = [
        "第 1 張 A4 · 經典海洋好友",
        "第 2 張 A4 · 珊瑚礁大明星",
        "第 3 張 A4 · 海底奇遇記",
        "第 4 張 A4 · 童話夢幻海洋",
    ]

    cell_w = (w - qg["marginX"] * 2 - qg["gapX"]) / qg["cols"]
    cell_h = (h - qg["headerHeight"] - qg["footerHeight"] - qg["gapY"]) / qg["rows"]
    frame_size = min(qg["scanFrameSize"], cell_w - 12, cell_h - qg["labelHeight"] - 16)
    scale = frame_size / layout["canonicalSize"]

    for page_idx in range(0, len(species), 4):
        group = species[page_idx : page_idx + 4]
        pnum = page_idx // 4 + 1
        ptitle = page_titles[pnum - 1] if pnum - 1 < len(page_titles) else f"第 {pnum} 張 A4"

        page = Image.new("RGBA", (w, h), (255, 255, 255, 255))
        draw = ImageDraw.Draw(page)
        draw.text((w / 2, 54), f"塗鴉水族箱 環保專用圖紙 — {ptitle}", fill=(12, 74, 110, 255), font=title_font, anchor="mm")
        draw.text(
            (w / 2, 102),
            "一張 A4 印 4 隻更環保！四角黑色「回」字框與條碼請留白，畫完靠近單格或沿虛線剪開掃描即可。",
            fill=(71, 85, 105, 255),
            font=sub_font,
            anchor="mm",
        )

        # Dashed cutting guides
        mid_x = w / 2
        mid_y = qg["headerHeight"] + cell_h + qg["gapY"] / 2
        for y in range(int(qg["headerHeight"]) - 8, int(h - qg["footerHeight"]) + 8, 22):
            draw.line([(mid_x, y), (mid_x, min(y + 12, h - qg["footerHeight"] + 8))], fill=(203, 213, 225, 255), width=2)
        for x in range(int(qg["marginX"]) - 8, int(w - qg["marginX"]) + 8, 22):
            draw.line([(x, mid_y), (min(x + 12, w - qg["marginX"] + 8), mid_y)], fill=(203, 213, 225, 255), width=2)

        for idx, sp in enumerate(group):
            col = idx % qg["cols"]
            row = idx // qg["cols"]
            cell_x = qg["marginX"] + col * (cell_w + qg["gapX"])
            cell_y = qg["headerHeight"] + row * (cell_h + qg["gapY"])
            fx = cell_x + (cell_w - frame_size) / 2
            fy = cell_y + qg["labelHeight"] + (cell_h - qg["labelHeight"] - frame_size) / 2

            draw.text((cell_x + cell_w / 2, cell_y + 26), sp["name"], fill=(15, 23, 42, 255), font=label_font, anchor="mm")
            draw.rectangle([fx - 6, fy - 6, fx + frame_size + 6, fy + frame_size + 6], outline=(226, 232, 240, 255), width=2)

            for key in ("tl", "tr", "br", "bl"):
                m = layout["markers"][key]
                draw_marker(draw, fx + m["x"] * scale, fy + m["y"] * scale, layout["markerSize"] * scale, layout["markerModuleRatio"])

            bc = layout["barcode"]
            bits = list(bc["startSync"]) + list(sp["barcodeBits"]) + list(bc["endSync"])
            bit_cell_w = (bc["width"] * scale) / bc["cellCount"]
            for i, bit in enumerate(bits):
                if bit == 1:
                    x0 = fx + bc["x"] * scale + i * bit_cell_w + 1.5
                    y0 = fy + bc["y"] * scale
                    draw.rectangle([x0, y0, x0 + bit_cell_w - 3, y0 + bc["height"] * scale], fill=(15, 18, 22, 255))

            outline = Image.open(root / "public" / "templates" / f"{sp['id']}-outline.png").convert("RGBA")
            tb = layout["templateBox"]
            target_sz = int(round(tb["size"] * scale))
            resized = outline.resize((target_sz, target_sz), Image.Resampling.LANCZOS)
            page.paste(resized, (int(round(fx + tb["x"] * scale)), int(round(fy + tb["y"] * scale))), resized)

        draw.text(
            (w / 2, h - 38),
            "環保 4 合 1 圖紙 · 畫完打開「塗鴉水族箱」點擊相機魚掃描單一動物方框即可！",
            fill=(100, 116, 139, 255),
            font=foot_font,
            anchor="mm",
        )
        out_path = out_dir / f"sheet-a4-{pnum}.png"
        page.convert("RGB").save(out_path)
        print(f"Exported {out_path}")


if __name__ == "__main__":
    main()
