#!/usr/bin/env python3
"""生成用于内存 / 性能审计的合成 EPUB（不在仓库里存二进制）。

用法：python3 scripts/make-audit-epub.py [章数] [图片宽] [图片高]
输出：test-data/audit-large.epub（test-data/ 已 gitignore）

每章一张随机噪声 PNG（压缩率极低，用来把图片链路撑起来）+ 一大段中文正文，
这样翻章时能明显看到「章节文档 / 图片 object URL 有没有被释放」。
"""
import os
import struct
import sys
import zipfile
import zlib

CHAPTERS = int(sys.argv[1]) if len(sys.argv) > 1 else 24
WIDTH = int(sys.argv[2]) if len(sys.argv) > 2 else 360
HEIGHT = int(sys.argv[3]) if len(sys.argv) > 3 else 480
OUT = os.path.join(os.path.dirname(__file__), '..', 'test-data', 'audit-large.epub')
OUT = os.path.abspath(OUT)


def png(width: int, height: int) -> bytes:
    raw = b''.join(b'\x00' + os.urandom(width * 3) for _ in range(height))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (struct.pack('>I', len(data)) + tag + data
                + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff))

    ihdr = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
            + chunk(b'IDAT', zlib.compress(raw, 1)) + chunk(b'IEND', b''))


CONTAINER = '''<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>'''

images = [png(WIDTH, HEIGHT) for _ in range(CHAPTERS)]
items, spine = [], []
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with zipfile.ZipFile(OUT, 'w') as z:
    z.writestr(zipfile.ZipInfo('mimetype'), 'application/epub+zip',
               compress_type=zipfile.ZIP_STORED)
    z.writestr('META-INF/container.xml', CONTAINER)
    for i in range(1, CHAPTERS + 1):
        items.append(f'<item id="img{i}" href="img{i}.png" media-type="image/png"/>')
        items.append(f'<item id="ch{i}" href="ch{i}.xhtml" media-type="application/xhtml+xml"/>')
        spine.append(f'<itemref idref="ch{i}"/>')
        body = ' '.join('这一章用来做内存与性能审计，正文重复填充内容以便产生可测量的文字量。'
                        for _ in range(60))
        xhtml = f'''<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第 {i} 章</title>
<style>p{{line-height:1.8}}img{{max-width:100%;height:auto}}</style></head>
<body><h1>第 {i} 章</h1><p>{body}</p><img src="img{i}.png" alt=""/><p>{body}</p></body></html>'''
        z.writestr(f'OEBPS/ch{i}.xhtml', xhtml)
        z.writestr(f'OEBPS/img{i}.png', images[i - 1])
    opf = f'''<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:audit-large-0001</dc:identifier>
    <dc:title>内存审计样书</dc:title>
    <dc:language>zh</dc:language>
    <dc:creator>oread</dc:creator>
  </metadata>
  <manifest>{"".join(items)}</manifest>
  <spine>{"".join(spine)}</spine>
</package>'''
    z.writestr('OEBPS/content.opf', opf)

print(f'{OUT}  {os.path.getsize(OUT) / 1048576:.2f} MB  ({CHAPTERS} chapters)')
