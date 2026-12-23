"""Cut the training photos out of the two public photo sets. We don't publish the photos, because they show real people.

    python prepare_photos.py CLINIC_FOLDER MIREIS_FOLDER

CLINIC_FOLDER is the unzipped "Upload data.zip" from doi.org/10.5281/zenodo.4381080 (0.7 GB).
MIREIS_FOLDER is the unzipped folder that holds MIREIS/, from doi.org/10.5281/zenodo.15735333 (15 GB).
Writes photos/ next to this file. *_photos.json says which photos, where to cut, and where the iris and pupil are.
"""
import json
import sys
from pathlib import Path
import cv2

HERE = Path(__file__).parent
clinic, mireis = Path(sys.argv[1]), Path(sys.argv[2])
(HERE / "photos").mkdir(exist_ok=True)
for name in ("train", "val", "test"):
    done = 0
    for photo in json.loads((HERE / f"{name}_photos.json").read_text()):
        folder = clinic if photo["src"] == "clinic" else mireis
        picture = cv2.imread(str(folder / photo["original"]))
        if picture is None:
            continue
        if photo["src"] == "clinic":
            picture = cv2.resize(picture, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
        else:
            left, top, width, height = photo["crop"]
            picture = picture[top:top + height, left:left + width]
        cv2.imwrite(str(HERE / photo["file"]), picture, [cv2.IMWRITE_JPEG_QUALITY, 95])
        done += 1
    print(f"{name}: {done} photos ready")
