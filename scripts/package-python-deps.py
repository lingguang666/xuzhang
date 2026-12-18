"""Copy installed Office/image readers into the matching Windows embedded runtime."""
from importlib import metadata,util
from pathlib import Path
import json,shutil,subprocess,sys
dest=Path(sys.argv[1]).resolve()
python=dest/'python.exe'
minor=subprocess.check_output([str(python),'-c','import sys;print(sys.version_info.minor)'],text=True).strip()
if minor!=str(sys.version_info.minor):raise SystemExit('Use the build Python matching the bundled Python minor version')
for module,package in [('docx','python-docx'),('pptx','python-pptx'),('PIL','pillow'),('lxml','lxml'),('openpyxl','openpyxl'),('xlrd','xlrd'),('et_xmlfile','et_xmlfile'),('xlsxwriter','xlsxwriter'),('typing_extensions','typing_extensions')]:
    spec=util.find_spec(module)
    if not spec:raise SystemExit('Missing build dependency: '+package)
    origin=Path(spec.origin)
    if spec.submodule_search_locations:
        shutil.copytree(origin.parent,dest/module,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__','*.pyc','tests'))
    else:
        shutil.copy2(origin,dest/origin.name)
    dist=metadata.distribution(package)
    for f in dist.files or []:
        if '..' in f.parts or '__pycache__' in f.parts or f.suffix in ('.pyc','.pdb') or f.is_absolute():continue
        src=Path(dist.locate_file(f))
        if not src.is_file():continue
        target=dest/f
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(src,target)
# Wheels normally carry their private DLLs. Conda installs the same libraries in
# Library/bin. Copy the transitive imports from there when building with Conda.
def imported_dlls(file):
    import struct
    blob=file.read_bytes()
    if blob[:2]!=b'MZ':return []
    u16=lambda off:struct.unpack_from('<H',blob,off)[0]
    u32=lambda off:struct.unpack_from('<I',blob,off)[0]
    pe=u32(60); opt=pe+24
    if blob[pe:pe+4]!=b'PE\0\0':return []
    start=opt+u16(pe+20)
    sections=[struct.unpack_from('<IIII',blob,start+40*i+8) for i in range(u16(pe+6))]
    def offset(rva):
        for size,addr,raw,at in sections:
            if addr<=rva<addr+max(size,raw):return at+rva-addr
        raise ValueError('Invalid section in '+str(file))
    directory=opt+(112 if u16(opt)==0x20b else 96)
    deps=[]
    for entry,stride,index in [(1,20,12),(13,32,4)]:
        rva=u32(directory+entry*8)
        if not rva:continue
        p=offset(rva)
        while u32(p+index):
            pos=offset(u32(p+index))
            deps.append(blob[pos:blob.index(b'\0',pos)].decode('ascii'))
            p+=stride
    return deps

bin_dir=Path(sys.prefix)/'Library/bin'
if bin_dir.exists():
    pending=list(dest.rglob('*.pyd'))+list(dest.rglob('*.dll'))
    shipped={p.name.lower() for p in pending};added=set()
    while pending:
        binary=pending.pop()
        for name in imported_dlls(binary):
            dll=bin_dir/name
            if name.lower() in shipped or not dll.is_file():continue
            target=dest/name
            shutil.copy2(dll,target);pending.append(target);shipped.add(name.lower());added.add(name.lower())
    # Carry the distribution's license files for the extra native libraries.
    for meta in (Path(sys.prefix)/'conda-meta').glob('*.json'):
        info=json.loads(meta.read_text('utf-8'))
        if any(Path(f).name.lower() in added for f in info.get('files',[])):
            location=Path(info.get('link',{}).get('source',''))/'info/licenses'
            if location.is_dir():shutil.copytree(location,dest/'licenses'/info['name'],dirs_exist_ok=True)
subprocess.run([str(python),'-B','-c','from PIL import Image;from lxml import etree;import docx,pptx,openpyxl,xlrd,pypdf;import io;docx.Document().save(io.BytesIO());pptx.Presentation().save(io.BytesIO())'],check=True)
