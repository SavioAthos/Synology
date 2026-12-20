#!/usr/bin/env python3
"""Builds a Docker image tarball (the `docker save` format that `docker load` reads) from a
root filesystem folder, without Docker. Used to put PS5Upload Fork's image inside the Synology
package. Created by Savio(TM).

    make-image.py <rootfs-dir> <out.tar.gz> <repo:tag> [--arch amd64]
"""
import argparse
import gzip
import hashlib
import io
import json
import os
import stat
import tarfile
import time

RUNTIME_UID = 65532


def layer_bytes(rootfs: str) -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w", format=tarfile.PAX_FORMAT) as tar:
        entries = []
        for dirpath, dirnames, filenames in os.walk(rootfs):
            dirnames.sort()
            for name in sorted(dirnames) + sorted(filenames):
                entries.append(os.path.join(dirpath, name))
        for full in entries:
            rel = os.path.relpath(full, rootfs)
            info = tar.gettarinfo(full, arcname=rel)
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            info.mtime = 0
            # /data: the engine's home, writable by the runtime user and by any `user:` override.
            if rel == "data":
                info.uid = info.gid = RUNTIME_UID
            if info.isreg():
                with open(full, "rb") as f:
                    tar.addfile(info, f)
            else:
                tar.addfile(info)
    return buf.getvalue()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("rootfs")
    ap.add_argument("out")
    ap.add_argument("tag")
    ap.add_argument("--arch", default="amd64")
    ap.add_argument("--source", default="https://github.com/SavioAthos/Synology")
    a = ap.parse_args()

    layer = layer_bytes(a.rootfs)
    diff_id = "sha256:" + hashlib.sha256(layer).hexdigest()
    created = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    config = {
        "architecture": a.arch,
        "os": "linux",
        "created": created,
        "config": {
            "User": f"{RUNTIME_UID}:{RUNTIME_UID}",
            "Env": [
                "HOME=/data",
                "TMPDIR=/tmp",
                "PS5UPLOAD_DOCKER=1",
                "PS5UPLOAD_BASE_URL=",
                "PS5UPLOAD_HTTPS=1",
                "LD_LIBRARY_PATH=/lib/x86_64-linux-gnu:/lib",
                "SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt",
            ],
            "Entrypoint": ["/ps5upload-engine"],
            "ExposedPorts": {"19113/tcp": {}, "19114/tcp": {}, "19261/udp": {}},
            "Volumes": {"/data": {}},
            "Healthcheck": {
                "Test": ["CMD", "/ps5upload-engine", "--healthcheck"],
                "Interval": 30_000_000_000,
                "Timeout": 5_000_000_000,
                "StartPeriod": 10_000_000_000,
                "Retries": 3,
            },
            "Labels": {
                "org.opencontainers.image.title": "PS5Upload Fork by Savio",
                "org.opencontainers.image.source": a.source,
                "org.opencontainers.image.licenses": "GPL-3.0",
                "org.opencontainers.image.vendor": "Savio Patruno",
            },
        },
        "rootfs": {"type": "layers", "diff_ids": [diff_id]},
        "history": [{"created": created, "created_by": "PS5Upload Fork by Savio (make-image.py)"}],
    }
    config_bytes = json.dumps(config, separators=(",", ":")).encode()
    config_name = hashlib.sha256(config_bytes).hexdigest() + ".json"
    layer_dir = diff_id.split(":")[1]
    manifest = [{"Config": config_name, "RepoTags": [a.tag], "Layers": [f"{layer_dir}/layer.tar"]}]
    repositories = {a.tag.rsplit(":", 1)[0]: {a.tag.rsplit(":", 1)[1]: layer_dir}}

    def add(tar, name, data, mode=0o644):
        info = tarfile.TarInfo(name)
        info.size = len(data)
        info.mode = mode
        info.mtime = 0
        tar.addfile(info, io.BytesIO(data))

    with gzip.open(a.out, "wb", compresslevel=9) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as tar:
            d = tarfile.TarInfo(layer_dir)
            d.type = tarfile.DIRTYPE
            d.mode = 0o755
            tar.addfile(d)
            add(tar, f"{layer_dir}/VERSION", b"1.0")
            add(tar, f"{layer_dir}/json", json.dumps({"id": layer_dir}).encode())
            add(tar, f"{layer_dir}/layer.tar", layer)
            add(tar, config_name, config_bytes)
            add(tar, "manifest.json", json.dumps(manifest).encode())
            add(tar, "repositories", json.dumps(repositories).encode())
    print(f"{a.out}: {a.tag}, layer {len(layer)/1e6:.1f} MB, config {config_name[:12]}")


if __name__ == "__main__":
    main()
