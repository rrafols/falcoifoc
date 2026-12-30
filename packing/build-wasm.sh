#!/bin/sh
# Needs Emscripten (brew install emscripten).
cd "$(dirname "$0")" && emcc -O3 -flto -msimd128 -ffp-contract=off -sSTANDALONE_WASM=0 --no-entry -sINITIAL_MEMORY=67108864 -sSTACK_SIZE=65536 -sEXPORTED_FUNCTIONS=_where,_result,_start,_unpack unpack.c -o unpack.wasm && cp unpack.wasm ../falco-i-foc/web/src/packed/ && ls -l unpack.wasm
