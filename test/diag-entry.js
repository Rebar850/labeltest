const fs=require('fs');process.argv.push(...fs.readFileSync('test/out/diag-args.txt','utf8').split(/\r?\n/).filter(Boolean));require('./diag.js');
