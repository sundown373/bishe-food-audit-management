/**
 * 简易“二维码”绘制（在 canvas 上画出优惠券码文本），
 * 采用普通 canvas API，提高兼容性，避免 2D Canvas 节点获取失败导致无法显示。
 */
function drawQrcodeToCanvas(canvasId, text, size, that) {
  if (!text) return;
  var ctx = wx.createCanvasContext(canvasId, that);
  var w = size;
  var h = size;
  ctx.setFillStyle('#ffffff');
  ctx.fillRect(0, 0, w, h);
  ctx.setFillStyle('#000000');
  ctx.setFontSize(16);
  ctx.setTextAlign('center');
  ctx.setTextBaseline('middle');
  ctx.fillText(text, w / 2, h / 2);
  ctx.draw();
}

module.exports = {
  drawQrcodeToCanvas: drawQrcodeToCanvas,
};
