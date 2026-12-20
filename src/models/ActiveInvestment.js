import mongoose from 'mongoose';
const schema=new mongoose.Schema({userId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},planId:{type:mongoose.Schema.Types.ObjectId,ref:'InvestmentPlan',required:true},currency:{type:String,enum:['USDT','BTC','ETH'],required:true},principalAmount:{type:mongoose.Schema.Types.Decimal128,required:true},totalEarned:{type:mongoose.Schema.Types.Decimal128,default:'0'},nextPayoutAt:Date,endsAt:Date,status:{type:String,enum:['ACTIVE','COMPLETED'],default:'ACTIVE'}},{timestamps:true});
export default mongoose.model('ActiveInvestment',schema);
