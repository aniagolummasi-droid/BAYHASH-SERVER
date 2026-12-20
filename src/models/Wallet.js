import mongoose from 'mongoose';
const schema=new mongoose.Schema({userId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},currency:{type:String,enum:['USDT','BTC','ETH'],required:true},availableBalance:{type:mongoose.Schema.Types.Decimal128,default:'0'},lockedBalance:{type:mongoose.Schema.Types.Decimal128,default:'0'}},{timestamps:true});
schema.index({userId:1,currency:1},{unique:true});
export default mongoose.model('Wallet',schema);
