import {buildWasm} from './build-wasm.mjs'
buildWasm('fit',['capacity','changes','reset','offer','commit','candidate','improve','selection'],['-mbulk-memory'])
