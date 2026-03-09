const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static('public'));

// --- 配置区 ---
const MONGODB_URI = 'mongodb://root:wd948p98@lkypet-mongodb.ns-zii9a7m8.svc:27017'; 
const DB_NAME = 'pet_lottery';
const ADMIN_PASSWORD = 'pet888'; // 管理后台简单密码

let db;
const client = new MongoClient(MONGODB_URI);

async function connectDB() {
    await client.connect();
    db = client.db(DB_NAME);
    console.log("Connected to MongoDB");
}
connectDB();

// --- API 路由 ---

// 1. 获取所有奖品 (用于前端展示和后台管理)
app.get('/api/prizes', async (req, res) => {
    const prizes = await db.collection('prizes').find().toArray();
    res.json(prizes);
});

// 2. 核心抽奖接口
app.post('/api/draw', async (req, res) => {
    const { phone } = req.body;
    if (!/^1[3-9]\d{9}$/.test(phone)) return res.status(400).json({ msg: '手机号格式不正确' });

    try {
        // 第一步：利用 MongoDB 唯一索引尝试插入记录，防止重复抽奖
        // 注意：你已经在终端执行过 db.records.createIndex({ "phone": 1 }, { unique: true })
        await db.collection('records').insertOne({ phone, createdAt: new Date() });

        // 第二步：获取有库存的奖品并计算概率
        const prizes = await db.collection('prizes').find({ stock: { $gt: 0 } }).toArray();
        if (prizes.length === 0) return res.json({ msg: '活动已结束' });

        const totalWeight = prizes.reduce((sum, p) => sum + p.weight, 0);
        let random = Math.random() * totalWeight;
        let winPrize = null;

        for (const p of prizes) {
            if (random < p.weight) {
                winPrize = p;
                break;
            }
            random -= p.weight;
        }

        // 第三步：更新库存和中奖信息
        await db.collection('prizes').updateOne({ _id: winPrize._id }, { $inc: { stock: -1 } });
        await db.collection('records').updateOne({ phone }, { $set: { prizeName: winPrize.name } });

        res.json({ success: true, prize: winPrize.name });

    } catch (err) {
        if (err.code === 11000) {
            res.json({ success: false, msg: '您已经参加过抽奖啦！' });
        } else {
            res.status(500).json({ msg: '服务器繁忙' });
        }
    }
});

// 3. 管理后台：更新奖品配置
app.post('/api/admin/update', async (req, res) => {
    const { password, id, stock, weight } = req.body;
    if (password !== ADMIN_PASSWORD) return res.status(403).json({ msg: '无权操作' });

    await db.collection('prizes').updateOne(
        { _id: new ObjectId(id) },
        { $set: { stock: parseInt(stock), weight: parseInt(weight) } }
    );
    res.json({ success: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));