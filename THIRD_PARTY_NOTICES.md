# Third-party notices

The application source is MIT licensed. Bundled dependencies retain their own licenses.

- Node.js 24.21.0, official Windows x64 binary: https://nodejs.org/dist/v24.21.0/ . The runtime includes `runtime/node/LICENSE`, including Node and third-party notices.
- CPython 3.13.15, official Windows embeddable distribution: https://www.python.org/downloads/release/python-31315/ . License: Python Software Foundation License and included third-party notices in `runtime/python/LICENSE.txt`.
- pypdf 6.10.0: https://pypi.org/project/pypdf/6.10.0/ . BSD-3-Clause. License files remain in the bundled `runtime/python/pypdf-6.10.0.dist-info` directory.
- npm dependencies are pinned by package-lock.json. Their package metadata and license files remain in node_modules in the Windows distribution.

No personal research documents, skill packages, API keys, or user databases are included.

## Chinese terminology dictionary

`term-pos.txt.gz` is the dictionary retained with the previous extractor in the source tree. It is a gzip copy of `jieba/dict.txt` from jieba 0.42.1. The uncompressed SHA-256 is `7197c3211ddd98962b036cdf40324d1ea2bfaa12bd028e68faa70111a88e12a8`. Source: https://github.com/fxsjy/jieba/tree/v0.42.1 .

The MIT License (MIT)

Copyright (c) 2013 Sun Junyi

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
