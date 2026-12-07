#!/usr/bin/env python3
"""Resolve and download the AndroidX/Cordova dependency closure for the
GG Bilhar APK manual build (no Gradle). Reads POMs from Google Maven and
Maven Central, resolves transitives (compile/runtime scopes, honoring
dependencyManagement incl. BOM imports, properties and exclusions) and
downloads the .aar/.jar artifacts. Conflict resolution keeps the highest
version (Gradle's default)."""
import os, re, sys, urllib.request, xml.etree.ElementTree as ET
from collections import deque

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "deps")
os.makedirs(OUT, exist_ok=True)

REPOS = [
    "https://dl.google.com/dl/android/maven2",
    "https://repo.maven.apache.org/maven2",
]
NS = {"m": "http://maven.apache.org/POM/4.0.0"}

_opener = urllib.request.build_opener(urllib.request.ProxyHandler(urllib.request.getproxies()))

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "gg-apk-manual/1.0"})
    with _opener.open(req, timeout=60) as r:
        return r.read()

def path_of(g, a, v, filename):
    return f"{g.replace('.', '/')}/{a}/{v}/{filename}"

_pom_cache = {}
def get_pom(g, a, v):
    key = (g, a, v)
    if key in _pom_cache:
        return _pom_cache[key]
    name = f"{a}-{v}.pom"
    data = None
    for repo in REPOS:
        try:
            data = fetch(f"{repo}/{path_of(g, a, v, name)}")
            break
        except Exception:
            continue
    if data is None:
        raise RuntimeError(f"POM not found: {g}:{a}:{v}")
    root = ET.fromstring(data)
    _pom_cache[key] = root
    return root

def text(el, tag):
    c = el.find(f"m:{tag}", NS)
    return c.text.strip() if c is not None and c.text else None

def subst(s, props):
    if s is None:
        return None
    def rep(m):
        return props.get(m.group(1), m.group(0))
    return re.sub(r"\$\{([^}]+)\}", rep, s)

def pom_model(g, a, v):
    """Return (packaging, properties, managed{ga: version}, deps[list]) with
    parent POM inheritance applied."""
    root = get_pom(g, a, v)
    props = {}
    managed = {}
    deps = []
    packaging = "jar"
    parent = root.find("m:parent", NS)
    if parent is not None:
        pg, pa, pv = text(parent, "groupId"), text(parent, "artifactId"), text(parent, "version")
        _, pprops, pmanaged, _ = pom_model(pg, pa, pv)
        props.update(pprops)
        managed.update(pmanaged)
    props["project.groupId"] = g
    props["project.artifactId"] = a
    props["project.version"] = v
    props["pom.groupId"] = g
    props["pom.version"] = v
    pel = root.find("m:properties", NS)
    if pel is not None:
        for child in pel:
            tag = child.tag.split("}")[-1]
            props[tag] = (child.text or "").strip()
    packaging = text(root, "packaging") or packaging
    dm = root.find("m:dependencyManagement/m:dependencies", NS)
    if dm is not None:
        for d in dm.findall("m:dependency", NS):
            dg = subst(text(d, "groupId"), props)
            da = subst(text(d, "artifactId"), props)
            dv = subst(text(d, "version"), props)
            dtype = subst(text(d, "type"), props) or "jar"
            dscope = text(d, "scope") or "compile"
            if dscope == "import" and dtype == "pom" and dv:
                try:
                    _, _, bmanaged, _ = pom_model(dg, da, dv)
                    for k, val in bmanaged.items():
                        managed.setdefault(k, val)
                except Exception as e:
                    print(f"  warn: BOM import failed {dg}:{da}:{dv}: {e}", file=sys.stderr)
                continue
            if dg and da and dv:
                managed[(dg, da)] = dv
    del_ = root.find("m:dependencies", NS)
    if del_ is not None:
        for d in del_.findall("m:dependency", NS):
            dg = subst(text(d, "groupId"), props)
            da = subst(text(d, "artifactId"), props)
            dv = subst(text(d, "version"), props)
            dtype = subst(text(d, "type"), props) or "jar"
            dscope = text(d, "scope") or "compile"
            optional = text(d, "optional") == "true"
            excl = set()
            exel = d.find("m:exclusions", NS)
            if exel is not None:
                for e in exel.findall("m:exclusion", NS):
                    excl.add((text(e, "groupId"), text(e, "artifactId")))
            if dv is None and (dg, da) in managed:
                dv = managed[(dg, da)]
            deps.append({"g": dg, "a": da, "v": dv, "type": dtype,
                         "scope": dscope, "optional": optional, "excl": excl})
    return packaging, props, managed, deps

def norm_ver(v):
    if v is None:
        return None
    v = v.strip()
    m = re.fullmatch(r"\[([^\],]+)\]", v)
    if m:
        return m.group(1).strip()
    m = re.fullmatch(r"[\[(]([^,]+),[^\])]*[\])]", v)
    if m:
        return m.group(1).strip()
    return v

def ver_key(v):
    parts = re.split(r"[.\-_]", v or "0")
    out = []
    for p in parts:
        out.append((0, int(p), "") if p.isdigit() else (1, 0, p))
    return out

ROOTS = [
    ("androidx.appcompat", "appcompat", "1.7.0"),
    ("androidx.coordinatorlayout", "coordinatorlayout", "1.2.0"),
    ("androidx.core", "core-splashscreen", "1.0.1"),
    ("androidx.core", "core", "1.15.0"),
    ("androidx.activity", "activity", "1.9.2"),
    # activity-ktx tem que acompanhar o activity: na 1.7.1 as
    # extensões viewModels moravam no -ktx; na 1.9.2 elas mudaram
    # para o artefato base — misturar os dois dá classe duplicada
    # no d8 (ActivityViewModelLazyKt$viewModels$1).
    ("androidx.activity", "activity-ktx", "1.9.2"),
    ("androidx.fragment", "fragment", "1.8.4"),
    ("androidx.webkit", "webkit", "1.12.1"),
    ("org.apache.cordova", "framework", "10.1.1"),
    # Anúncios reais (Versão 2.44): AdMob + Unity Ads.
    ("com.google.android.gms", "play-services-ads", "23.0.0"),
    ("com.unity3d.ads", "unity-ads", "4.22.0"),
    # Kotlin 1.9.25: o plugin do AdMob é Kotlin e compila com ela
    # (o build.gradle dele fixa kotlin 1.9.25). O resolver mantém a
    # maior versão, então o stdlib 1.8.22 antigo sai de uso.
    ("org.jetbrains.kotlin", "kotlin-stdlib", "1.9.25"),
]

resolved = {}   # (g,a) -> version
queue = deque()
for g, a, v in ROOTS:
    queue.append((g, a, v, frozenset()))
order = []
while queue:
    g, a, v, excl = queue.popleft()
    v = norm_ver(v)
    if v is None:
        print(f"  warn: no version for {g}:{a}, skipped", file=sys.stderr)
        continue
    if (g, a) in excl or ("*", "*") in excl:
        continue
    cur = resolved.get((g, a))
    if cur is not None and ver_key(cur) >= ver_key(v):
        continue
    resolved[(g, a)] = v
    order.append((g, a, v))
    try:
        _, _, _, deps = pom_model(g, a, v)
    except Exception as e:
        print(f"  warn: POM failed {g}:{a}:{v}: {e}", file=sys.stderr)
        continue
    for d in deps:
        if d["scope"] not in ("compile", "runtime"):
            continue
        if d["optional"]:
            continue
        if d["type"] == "pom":
            continue
        queue.append((d["g"], d["a"], d["v"], excl | d["excl"]))

print(f"Resolved {len(resolved)} artifacts:")
failures = []
for (g, a), v in sorted(resolved.items()):
    try:
        packaging, _, _, _ = pom_model(g, a, v)
    except Exception:
        packaging = "jar"
    exts = []
    if packaging == "aar":
        exts = ["aar"]
    elif packaging == "jar":
        exts = ["jar"]
    else:
        exts = ["jar", "aar"]
    got = None
    for ext in exts:
        fname = f"{a}-{v}.{ext}"
        dest = os.path.join(OUT, f"{g}--{a}--{v}.{ext}")
        if os.path.exists(dest) and os.path.getsize(dest) > 0:
            got = ext
            break
        for repo in REPOS:
            try:
                data = fetch(f"{repo}/{path_of(g, a, v, fname)}")
                with open(dest, "wb") as f:
                    f.write(data)
                got = ext
                break
            except Exception:
                continue
        if got:
            break
    status = got if got else "FAILED"
    if not got:
        failures.append(f"{g}:{a}:{v}")
    print(f"  {g}:{a}:{v} [{packaging}] -> {status}")

if failures:
    print("FAILURES:", ", ".join(failures))
    sys.exit(1)
print("All artifacts downloaded to", OUT)
