#!/bin/sh
# Build a .vpp headlessly with Visual Paradigm's plugin runner.
#   1. compile the builder plugin and install it into VP's plugin folder
#   2. create an empty project (ImportXMI of an empty model)
#   3. write the spec with a uml/tools spec script and run the plugin on it
# Usage: sh uml/vp-plugin/build_vpp.sh [OUTPUT.vpp] [SPEC_SCRIPT]
#   RAD (default): sh uml/vp-plugin/build_vpp.sh
#   SDD:           sh uml/vp-plugin/build_vpp.sh sdd/SDD_22COMP1035.vpp sdd_vpp_spec.py
set -e

HERE="$(cd "$(dirname "$0")" && pwd)"
UML="$(dirname "$HERE")"
OUT="${1:-$UML/RAD_22COMP1035.vpp}"
SPEC_SCRIPT="${2:-vpp_spec.py}"
case "$OUT" in /*) ;; *) OUT="$PWD/$OUT" ;; esac
VP="/Applications/Visual Paradigm.app/Contents/Resources"
JAVA="$VP/jre.bundle/Contents/Home/bin/java"
PLUGIN_ID="pruvision.vpbuilder"
PLUGIN_DIR="$HOME/Library/Application Support/VisualParadigm/plugins/$PLUGIN_ID"
WORK="$(mktemp -d)"

javac --release 11 -cp "$VP/app/lib/openapi.jar" -d "$WORK/classes" "$HERE/src/pruvision/vpbuilder/BuilderPlugin.java"
rm -rf "$PLUGIN_DIR"
mkdir -p "$PLUGIN_DIR"
cp -R "$WORK/classes" "$PLUGIN_DIR/classes"
cp "$HERE/plugin.xml" "$PLUGIN_DIR/plugin.xml"

cat > "$WORK/empty.xmi" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<xmi:XMI xmi:version="2.1" xmlns:xmi="http://schema.omg.org/spec/XMI/2.1" xmlns:uml="http://schema.omg.org/spec/UML/2.1">
  <uml:Model xmi:id="_empty" name="PRUVISION"/>
</xmi:XMI>
EOF
python3 "$UML/tools/$SPEC_SCRIPT" "$WORK/spec.tsv"

cd "$VP/app/bin"
CP=".:../lib/vpplatform.jar:../lib/jniwrap.jar:../lib/winpack.jar:../ormlib/orm.jar:../ormlib/orm-core.jar:$(ls ../lib/lib*.jar | tr '\n' ':')"
run() { "$JAVA" -Xmx2g -Djava.awt.headless=true -cp "$CP" "$@" 2>&1 | grep -v "Key-Mapping"; }

run com.vp.cmd.ImportXMI -project "$WORK/base.vpp" -file "$WORK/empty.xmi"
run com.vp.cmd.Plugin -project "$WORK/base.vpp" -pluginid "$PLUGIN_ID" -pluginargs "$WORK/spec.tsv $WORK/out.vpp"

cp "$WORK/out.vpp" "$OUT"
rm -rf "$PLUGIN_DIR" "$WORK"
echo "Built: $OUT"
