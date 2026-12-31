import {buildWasm} from './build-wasm.mjs'
buildWasm('qr-encode',['input','capacity','output','encode','svgPath','draw'],['-mbulk-memory'])
