const app = getApp();

var PROVINCE_CITY_LIST = [
  { name: '全部', cities: [] },
  { name: '北京市', cities: ['东城区', '西城区', '朝阳区', '海淀区', '丰台区', '通州区', '顺义区', '昌平区', '大兴区'] },
  { name: '天津市', cities: ['和平区', '河东区', '河西区', '南开区', '河北区', '红桥区', '滨海新区'] },
  { name: '河北省', cities: ['石家庄市', '唐山市', '秦皇岛市', '邯郸市', '邢台市', '保定市', '张家口市', '承德市', '沧州市', '廊坊市', '衡水市'] },
  { name: '山西省', cities: ['太原市', '大同市', '阳泉市', '长治市', '晋城市', '朔州市', '晋中市', '运城市', '忻州市', '临汾市', '吕梁市'] },
  { name: '内蒙古自治区', cities: ['呼和浩特市', '包头市', '乌海市', '赤峰市', '通辽市', '鄂尔多斯市', '呼伦贝尔市', '巴彦淖尔市', '乌兰察布市'] },
  { name: '辽宁省', cities: ['沈阳市', '大连市', '鞍山市', '抚顺市', '本溪市', '丹东市', '锦州市', '营口市', '阜新市', '辽阳市', '盘锦市', '铁岭市', '朝阳市', '葫芦岛市'] },
  { name: '吉林省', cities: ['长春市', '吉林市', '四平市', '辽源市', '通化市', '白山市', '松原市', '白城市'] },
  { name: '黑龙江省', cities: ['哈尔滨市', '齐齐哈尔市', '鸡西市', '鹤岗市', '双鸭山市', '大庆市', '伊春市', '佳木斯市', '七台河市', '牡丹江市', '黑河市', '绥化市'] },
  { name: '上海市', cities: ['黄浦区', '徐汇区', '长宁区', '静安区', '普陀区', '虹口区', '杨浦区', '闵行区', '宝山区', '嘉定区', '浦东新区', '金山区', '松江区', '青浦区', '奉贤区', '崇明区'] },
  { name: '江苏省', cities: ['南京市', '无锡市', '徐州市', '常州市', '苏州市', '南通市', '连云港市', '淮安市', '盐城市', '扬州市', '镇江市', '泰州市', '宿迁市'] },
  { name: '浙江省', cities: ['杭州市', '宁波市', '温州市', '嘉兴市', '湖州市', '绍兴市', '金华市', '衢州市', '舟山市', '台州市', '丽水市'] },
  { name: '安徽省', cities: ['合肥市', '芜湖市', '蚌埠市', '淮南市', '马鞍山市', '淮北市', '铜陵市', '安庆市', '黄山市', '滁州市', '阜阳市', '宿州市', '六安市', '亳州市', '池州市', '宣城市'] },
  { name: '福建省', cities: ['福州市', '厦门市', '莆田市', '三明市', '泉州市', '漳州市', '南平市', '龙岩市', '宁德市'] },
  { name: '江西省', cities: ['南昌市', '景德镇市', '萍乡市', '九江市', '新余市', '鹰潭市', '赣州市', '吉安市', '宜春市', '抚州市', '上饶市'] },
  { name: '山东省', cities: ['济南市', '青岛市', '淄博市', '枣庄市', '东营市', '烟台市', '潍坊市', '济宁市', '泰安市', '威海市', '日照市', '临沂市', '德州市', '聊城市', '滨州市', '菏泽市'] },
  { name: '河南省', cities: ['郑州市', '开封市', '洛阳市', '平顶山市', '安阳市', '鹤壁市', '新乡市', '焦作市', '濮阳市', '许昌市', '漯河市', '三门峡市', '南阳市', '商丘市', '信阳市', '周口市', '驻马店市'] },
  { name: '湖北省', cities: ['武汉市', '黄石市', '十堰市', '宜昌市', '襄阳市', '鄂州市', '荆门市', '孝感市', '荆州市', '黄冈市', '咸宁市', '随州市', '恩施土家族苗族自治州'] },
  { name: '湖南省', cities: ['长沙市', '株洲市', '湘潭市', '衡阳市', '邵阳市', '岳阳市', '常德市', '张家界市', '益阳市', '郴州市', '永州市', '怀化市', '娄底市', '湘西土家族苗族自治州'] },
  { name: '广东省', cities: ['广州市', '韶关市', '深圳市', '珠海市', '汕头市', '佛山市', '江门市', '湛江市', '茂名市', '肇庆市', '惠州市', '梅州市', '汕尾市', '河源市', '阳江市', '清远市', '东莞市', '中山市', '潮州市', '揭阳市', '云浮市'] },
  { name: '广西壮族自治区', cities: ['南宁市', '柳州市', '桂林市', '梧州市', '北海市', '防城港市', '钦州市', '贵港市', '玉林市', '百色市', '贺州市', '河池市', '来宾市', '崇左市'] },
  { name: '海南省', cities: ['海口市', '三亚市', '三沙市', '儋州市'] },
  { name: '重庆市', cities: ['万州区', '涪陵区', '渝中区', '大渡口区', '江北区', '沙坪坝区', '九龙坡区', '南岸区', '北碚区', '綦江区', '大足区', '渝北区', '巴南区', '黔江区', '长寿区', '江津区', '合川区', '永川区', '南川区'] },
  { name: '四川省', cities: ['成都市', '自贡市', '攀枝花市', '泸州市', '德阳市', '绵阳市', '广元市', '遂宁市', '内江市', '乐山市', '南充市', '眉山市', '宜宾市', '广安市', '达州市', '雅安市', '巴中市', '资阳市', '阿坝藏族羌族自治州', '甘孜藏族自治州', '凉山彝族自治州'] },
  { name: '贵州省', cities: ['贵阳市', '六盘水市', '遵义市', '安顺市', '毕节市', '铜仁市', '黔西南布依族苗族自治州', '黔东南苗族侗族自治州', '黔南布依族苗族自治州'] },
  { name: '云南省', cities: ['昆明市', '曲靖市', '玉溪市', '保山市', '昭通市', '丽江市', '普洱市', '临沧市', '楚雄彝族自治州', '红河哈尼族彝族自治州', '文山壮族苗族自治州', '西双版纳傣族自治州', '大理白族自治州', '德宏傣族景颇族自治州', '怒江傈僳族自治州', '迪庆藏族自治州'] },
  { name: '西藏自治区', cities: ['拉萨市', '日喀则市', '昌都市', '林芝市', '山南市', '那曲市', '阿里地区'] },
  { name: '陕西省', cities: ['西安市', '铜川市', '宝鸡市', '咸阳市', '渭南市', '延安市', '汉中市', '榆林市', '安康市', '商洛市'] },
  { name: '甘肃省', cities: ['兰州市', '嘉峪关市', '金昌市', '白银市', '天水市', '武威市', '张掖市', '平凉市', '酒泉市', '庆阳市', '定西市', '陇南市', '临夏回族自治州', '甘南藏族自治州'] },
  { name: '青海省', cities: ['西宁市', '海东市', '海北藏族自治州', '黄南藏族自治州', '海南藏族自治州', '果洛藏族自治州', '玉树藏族自治州', '海西蒙古族藏族自治州'] },
  { name: '宁夏回族自治区', cities: ['银川市', '石嘴山市', '吴忠市', '固原市', '中卫市'] },
  { name: '新疆维吾尔自治区', cities: ['乌鲁木齐市', '克拉玛依市', '吐鲁番市', '哈密市', '昌吉回族自治州', '博尔塔拉蒙古自治州', '巴音郭楞蒙古自治州', '阿克苏地区', '克孜勒苏柯尔克孜自治州', '喀什地区', '和田地区', '伊犁哈萨克自治州', '塔城地区', '阿勒泰地区'] },
];

var ASSIGNED_OPTIONS = [
  { value: '', label: '全部' },
  { value: 1, label: '已分配' },
  { value: 0, label: '未分配' },
];

Page({
  data: {
    userInfo: null,
    keyword: '',
    assignedFilter: '',
    assignedFilterIndex: 0,
    assignedOptions: ASSIGNED_OPTIONS,
    provinceList: PROVINCE_CITY_LIST,
    selectedRegionLabel: '全部',
    selectedRegionValue: '',
    regionPopupShow: false,
    regionExpandIndex: -1,
    list: [],
    loading: true,
    empty: false,
  },

  onLoad: function () {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadList();
  },

  onShow: function () {},

  goApply: function () {
    wx.navigateTo({ url: '/pages/headquarters/manager-apply' });
  },

  onKeywordInput: function (e) {
    this.setData({ keyword: (e.detail && e.detail.value) || '' });
  },

  onAssignedChange: function (e) {
    var idx = (e.detail && e.detail.value) != null ? Number(e.detail.value) : 0;
    var opts = this.data.assignedOptions;
    var item = opts[idx];
    var value = item ? item.value : '';
    this.setData({ assignedFilter: value, assignedFilterIndex: idx });
    this.loadList();
  },

  openRegionPopup: function () {
    this.setData({ regionPopupShow: true, regionExpandIndex: -1 });
  },

  closeRegionPopup: function () {
    this.setData({ regionPopupShow: false, regionExpandIndex: -1 });
  },

  toggleRegionExpand: function (e) {
    var idx = e.currentTarget.dataset.index;
    var cur = this.data.regionExpandIndex;
    this.setData({ regionExpandIndex: cur === idx ? -1 : idx });
  },

  selectRegion: function (e) {
    var value = e.currentTarget.dataset.value !== undefined ? e.currentTarget.dataset.value : '';
    var label = e.currentTarget.dataset.label || (value || '全部');
    var that = this;
    this.setData(
      { selectedRegionValue: value, selectedRegionLabel: label, regionPopupShow: false, regionExpandIndex: -1 },
      function () { that.loadList(); }
    );
  },

  onSearch: function () {
    this.loadList();
  },

  loadList: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    this.setData({ loading: true });
    var url = baseUrl + '/api/manager-applications/approved?headquarters_id=' + userInfo.id;
    if (this.data.assignedFilter !== '') {
      url += '&assigned=' + this.data.assignedFilter;
    }
    if (this.data.keyword) {
      url += '&keyword=' + encodeURIComponent(this.data.keyword);
    }
    if (this.data.selectedRegionValue) {
      url += '&region=' + encodeURIComponent(this.data.selectedRegionValue);
    }
    var that = this;
    wx.request({
      url: url,
      method: 'GET',
      success: function (res) {
        var raw = (res.data && res.data.data) || [];
        that.setData({ list: raw, loading: false, empty: raw.length === 0 });
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  goAssignStore: function (e) {
    var managerId = e.currentTarget.dataset.managerId;
    var nickname = e.currentTarget.dataset.nickname || '';
    if (!managerId) return;
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    var url = '/pages/headquarters/store-picker?manager_id=' + managerId + '&headquarters_id=' + userInfo.id;
    if (nickname) url += '&manager_nickname=' + encodeURIComponent(nickname);
    wx.navigateTo({ url: url });
  },

  revokeManager: function (e) {
    var userId = e.currentTarget.dataset.userId;
    var nickname = e.currentTarget.dataset.nickname || '该店长';
    if (!userId) return;
    var that = this;
    wx.showModal({
      title: '取消店长资格',
      content: '确定解除“' + nickname + '”的店长资格吗？其负责的店铺将清空店长。',
      success: function (res) {
        if (!res.confirm) return;
        var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
        var userInfo = that.data.userInfo;
        wx.showLoading({ title: '处理中...' });
        wx.request({
          url: baseUrl + '/api/manager-applications/revoke',
          method: 'POST',
          header: { 'content-type': 'application/json' },
          data: { user_id: userId, headquarters_id: userInfo.id },
          success: function (r) {
            wx.hideLoading();
            if (r.data && r.data.code === 200) {
              wx.showToast({ title: '已解除', icon: 'success' });
              that.loadList();
            } else {
              wx.showToast({ title: (r.data && r.data.message) || '操作失败', icon: 'none' });
            }
          },
          fail: function () {
            wx.hideLoading();
            wx.showToast({ title: '网络错误', icon: 'none' });
          },
        });
      },
    });
  },

  onPullDownRefresh: function () {
    this.loadList();
    wx.stopPullDownRefresh();
  },

  goTab: function (e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});
