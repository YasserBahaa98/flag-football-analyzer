cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/players/models
g(){ mkdir -p "$1"; [ -s "$1/$3" ] || curl -sSL --fail -o "$1/$3" "https://huggingface.co/$2/resolve/main/$4" && echo "ok $1/$3 $(stat -c %s $1/$3)" || echo "FAIL $2 $4"; }
g rfl Younicorn/rf-detr-large-ONNX model.onnx onnx/model.onnx
g rfm onnx-community/rfdetr_medium-ONNX model.onnx onnx/model.onnx
g segl Younicorn/rf-detr-seg-large-ONNX model.onnx onnx/model.onnx
g seg2 Younicorn/rf-detr-seg-xxlarge-ONNX model.onnx onnx/model.onnx
g dfx onnx-community/dfine_x_obj2coco-ONNX model.onnx onnx/model.onnx
g dfl onnx-community/dfine_l_obj2coco_e25-ONNX model.onnx onnx/model.onnx
g pose LibreYOLO/LibreRFDETRx-pose model.onnx LibreRFDETRx-pose.onnx
for f in config.json preprocessor_config.json; do for r in rfl:Younicorn/rf-detr-large-ONNX segl:Younicorn/rf-detr-seg-large-ONNX seg2:Younicorn/rf-detr-seg-xxlarge-ONNX dfx:onnx-community/dfine_x_obj2coco-ONNX rfm:onnx-community/rfdetr_medium-ONNX; do g ${r%%:*} ${r#*:} $f $f; done; done
