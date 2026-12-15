"""Compatibility entrypoint. The authoritative checker belongs to argument-refinement."""
import runpy
from pathlib import Path
_target=Path(__file__).resolve().parents[2]/'argument-refinement'/'scripts'/'check_preflight.py'
if __name__=='__main__':
    runpy.run_path(str(_target),run_name='__main__')
else:
    globals().update({k:v for k,v in runpy.run_path(str(_target)).items() if not k.startswith('__')})
