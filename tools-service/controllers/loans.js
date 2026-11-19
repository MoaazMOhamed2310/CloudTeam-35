// Tool loans (owner: Mayan)
// GET   /api/loans              own loans (resident) or all (admin), with dueDate, overdue and fineSoFar
// GET   /api/loans/overdue      tools that are late (admin)
// PATCH /api/loans/:id/return   { condition }   the borrower or an admin
//                               A late return creates an unpaid fine (see utils/fines.js)
const toolService = require('../services/toolService');
const auditService = require('../services/auditService');
const { sendError, toId } = require('../utils/helpers');
const { fineFor } = require('../utils/fines');

// A loan that is still out and late shows the fine it has built up so far
function addFineSoFar(loan) {
  return { ...loan, fineSoFar: loan.status === 'on_loan' ? fineFor(loan.daysLate) : 0 };
}

const conditions = new Set(['good', 'fair', 'damaged']);

async function listLoans(req, res, next) {
  try {
    const loans = req.user.role === 'admin'
      ? await toolService.readAllLoans()
      : await toolService.readLoansOfUser(req.user.id);
    res.status(200).json(loans.map(addFineSoFar));
  } catch (error) {
    next(error);
  }
}

async function listOverdue(req, res, next) {
  try {
    const loans = await toolService.readOverdueLoans();
    res.status(200).json(loans.map(addFineSoFar));
  } catch (error) {
    next(error);
  }
}

async function returnTool(req, res, next) {
  try {
    const { condition } = req.body || {};
    if (!conditions.has(condition)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Condition must be good, fair or damaged.');
    }

    const loanId = toId(req.params.id);
    const loan = loanId ? await toolService.findLoan(loanId) : null;

    // A resident can only return their own loan (someone else's answers 404)
    if (!loan || (req.user.role !== 'admin' && loan.userId !== req.user.id)) {
      return sendError(res, 404, 'LOAN_NOT_FOUND', 'Loan not found.');
    }
    if (loan.status !== 'on_loan') {
      return sendError(res, 409, 'ALREADY_RETURNED', 'This tool has already been returned.');
    }

    const updated = await toolService.returnLoan(loanId, condition);
    await toolService.setCondition(loan.toolId, condition);
    await auditService.addLog(req.user.id, 'loan.return', `Returned ${loan.toolName} (${condition})`);

    // Returned late: the fine is saved as unpaid (daysLate was worked out before the return)
    let fine = null;
    if (loan.daysLate > 0) {
      fine = await toolService.createFine(loanId, loan.userId, loan.daysLate, fineFor(loan.daysLate));
      await auditService.addLog(req.user.id, 'fine.create',
        `${loan.userName}: ${fine.amount} EGP for returning ${loan.toolName} ${loan.daysLate} day(s) late`);
    }

    res.status(200).json({ ...updated, fine });
  } catch (error) {
    next(error);
  }
}

module.exports = { listLoans, listOverdue, returnTool };
