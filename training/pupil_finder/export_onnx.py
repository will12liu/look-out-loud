"""python export_onnx.py IN.pt OUT.onnx : wraps the model so it takes RGB 0..1 and gives probabilities."""
import sys, torch
from train import EyeNet
class Wrap(torch.nn.Module):
    def __init__(s, n): super().__init__(); s.n = n
    def forward(s, x): return torch.sigmoid(s.n(x))
n = EyeNet(); n.load_state_dict(torch.load(sys.argv[1])); m = Wrap(n).eval()
torch.onnx.export(m, torch.zeros(1, 3, 128, 128), sys.argv[2], input_names=['image'], output_names=['iris_pupil'], dynamic_axes={'image': {0: 'n'}, 'iris_pupil': {0: 'n'}}, opset_version=17, dynamo=False)
