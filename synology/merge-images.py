#!/usr/bin/env python3
"""Merges several `docker save` images into one tarball that `docker load` reads in one go, each
under its own tag. PS5Upload Fork by Savio uses it for the universal Synology package: the
amd64 and the arm64 image travel together and the NAS runs the one that fits its processor.
Created by Savio(TM).

    merge-images.py <out.tar.gz> <image.tar.gz>=<repo:tag> [<image.tar.gz>=<repo:tag> ...]

Each input is a `docker save` tarball with one image (legacy or OCI layout). Only manifest.json
is written at the top, so every Docker version loads it the classic way.
"""
import gzip
import io
import json
import sys
import tarfile


def open_any(path: str) -> tarfile.TarFile:
    return tarfile.open(path, mode="r:*")


def main() -> None:
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    out = sys.argv[1]
    entries = []
    with gzip.open(out, "wb", compresslevel=6) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as dst:
            for n, spec in enumerate(sys.argv[2:]):
                path, tag = spec.rsplit("=", 1)
                prefix = f"img{n}"
                src = open_any(path)
                manifest = json.load(src.extractfile("manifest.json"))
                if len(manifest) != 1:
                    sys.exit(f"{path}: expected one image, found {len(manifest)}")
                m = manifest[0]
                wanted = {m["Config"], *m["Layers"]}
                for member in src.getmembers():
                    if member.name.lstrip("./") not in wanted:
                        continue
                    data = src.extractfile(member)
                    info = tarfile.TarInfo(f"{prefix}/{member.name.lstrip('./')}")
                    info.size = member.size
                    info.mode = 0o644
                    info.mtime = 0
                    dst.addfile(info, data)
                entries.append({
                    "Config": f"{prefix}/{m['Config']}",
                    "RepoTags": [tag],
                    "Layers": [f"{prefix}/{layer}" for layer in m["Layers"]],
                })
                cfg = json.load(src.extractfile(m["Config"]))
                print(f"{tag}: {cfg.get('architecture')} from {path}")
            data = json.dumps(entries).encode()
            info = tarfile.TarInfo("manifest.json")
            info.size = len(data)
            info.mode = 0o644
            dst.addfile(info, io.BytesIO(data))
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
