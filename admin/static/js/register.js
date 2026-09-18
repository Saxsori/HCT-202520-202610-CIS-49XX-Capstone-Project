const btnConsumer = document.getElementById('btn-consumer');
const btnProsumer = document.getElementById('btn-prosumer');
const typeInput = document.getElementById('householdType');
const vulnSection = document.getElementById('vulnSection');
const vulnErr = document.getElementById('vulnErr');

function setType(val) {
  typeInput.value = val;
  btnConsumer.classList.toggle('active', val === 'consumer');
  btnProsumer.classList.toggle('active', val === 'prosumer');

  if (val === 'consumer') {
    vulnSection.classList.add('visible');
  } else {
    vulnSection.classList.remove('visible');
    document.querySelectorAll('input[name="vulnerabilityFlag"]').forEach(cb => cb.checked = false);
    vulnErr.style.display = 'none';
  }
}

btnConsumer.addEventListener('click', () => setType('consumer'));
btnProsumer.addEventListener('click', () => setType('prosumer'));

const form = document.getElementById('registerForm');

form.addEventListener('submit', function (e) {
  let valid = true;

  const fields = [
    { id: 'firstName', errId: 'firstNameErr', check: v => v.trim() !== '' },
    { id: 'lastName', errId: 'lastNameErr', check: v => v.trim() !== '' },
    { id: 'email', errId: 'emailErr', check: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) },
    { id: 'HouseholdLocation', errId: 'locationErr', check: v => v.trim() !== '' },
  ];

  fields.forEach(f => {
    const input = document.getElementById(f.id);
    const errSpan = document.getElementById(f.errId);
    if (!f.check(input.value)) {
      input.classList.add('invalid');
      errSpan.style.display = 'block';
      valid = false;
    } else {
      input.classList.remove('invalid');
      errSpan.style.display = 'none';
    }
  });

  if (typeInput.value === 'consumer') {
    const checkedCount = document.querySelectorAll('input[name="vulnerabilityFlag"]:checked').length;
    const isChecked = checkedCount > 0;
    vulnErr.style.display = isChecked ? 'none' : 'block';
    if (!isChecked) valid = false;
  } else {
    vulnErr.style.display = 'none';
  }

  if (!valid) {
    e.preventDefault();
  } else {
    form.classList.add('submitted');
  }
});