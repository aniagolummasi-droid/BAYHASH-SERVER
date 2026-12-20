import {Router} from 'express';import {auth} from '../middlewares/auth.js';import {handleAgentMessage} from '../services/agentService.js';
const r=Router();r.post('/chat',auth,async(req,res)=>{if(!req.body.message)return res.status(400).json({message:'Message is required'});res.json({reply:await handleAgentMessage(req.user._id,req.body.message)})});export default r;
