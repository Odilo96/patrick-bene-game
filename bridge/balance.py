"""Pure conversion for hid-wiimote's four calibrated centikilogram axes."""


def balance_sample(values):
    # Linux hid-wiimote: HAT0X=top right, HAT0Y=bottom right,
    # HAT1X=top left, HAT1Y=bottom left. Each unit is 0.01 kg.
    tr, br, tl, bl = (max(0, v) / 100 for v in values)
    total = tr + br + tl + bl
    if total < 5:
        return {"type": "balance", "connected": True,
                "x": 0, "y": 0, "weight": round(total, 2)}
    return {"type": "balance", "connected": True,
            "x": (tr + br - tl - bl) / total,
            "y": (br + bl - tr - tl) / total,
            "weight": round(total, 2)}
