import json, re
data=json.load(open('house_data.json'))
t=open('template.html').read()
js='const HOUSE = '+json.dumps(data,separators=(',',':'))+';'
assert '/*HOUSE_DATA*/' in t and '/*PDF_DATA*/' in t and '/*THREE_JS*/' in t
three=open('vendor_three/node_modules/three/build/three.min.js').read(); assert '</script' not in three
pdf='const PDFIMG = '+open('pdf_images.json').read()+';'
open('../powell-st-furnish.html','w').write(t.replace('/*HOUSE_DATA*/',js).replace('/*PDF_DATA*/',pdf).replace('/*THREE_JS*/',three))
print('written', len(t)+len(js)+len(pdf)+len(three))
