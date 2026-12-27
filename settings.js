function saveMaxSpeed() {
  var value = document.getElementById('maxSpeedSetting').value;
  chrome.storage.sync.set({
    maxSpeedSetting: value
  }, function() {
    
  });
}

function saveHotkeys() {
  var value = document.getElementById('hotkeysSetting').value;
  chrome.storage.sync.set({
    hotkeysSetting: value
  }, function() {
    
  });
}

function saveKeepSpeed() {
  var value = document.getElementById('keepSpeedSetting').value;
  chrome.storage.sync.set({
    keepSpeedSetting: value
  }, function() {
    
  });
}

function restoreOptions() {
  chrome.storage.sync.get({
    maxSpeedSetting: 'x8',
    hotkeysSetting: 's3',
    keepSpeedSetting: 'yes'
  }, function(items) {
    document.getElementById('maxSpeedSetting').value = items.maxSpeedSetting;
    document.getElementById('hotkeysSetting').value = items.hotkeysSetting;
    document.getElementById('keepSpeedSetting').value = items.keepSpeedSetting;
  });
}

document.addEventListener('DOMContentLoaded', restoreOptions);

document.getElementById('maxSpeedSetting').addEventListener('change', saveMaxSpeed);
document.getElementById('hotkeysSetting').addEventListener('change', saveHotkeys);
document.getElementById('keepSpeedSetting').addEventListener('change', saveKeepSpeed);
const sender = document.querySelector('#sender');
const receiver = document.querySelector('#receiver');
const saved = document.querySelector('#saved');
sender.value = chrome.runtime.id;
sender.onclick = () => sender.select();
const promptField = document.querySelector('#analysisPrompt');
const defaultPrompt = VideoAnalysis.defaultPrompt();
chrome.storage.local.get(['fastGPTId', 'analysisPrompt']).then(({fastGPTId, analysisPrompt}) => {
  promptField.value = analysisPrompt || defaultPrompt;
  receiver.value = fastGPTId || '';
});
promptField.oninput = () => { saved.textContent = ''; };
document.querySelector('#resetPrompt').onclick = () => {
  promptField.value = defaultPrompt;
  promptField.scrollTop = 0;
  saved.textContent = 'Click Save to apply';
};
receiver.oninput = () => {
  receiver.value = receiver.value.trim();
  receiver.setCustomValidity(receiver.value === sender.value ? 'Enter FastGPT’s ID here.' : '');
  saved.textContent = '';
};
document.querySelector('#pair').onsubmit = async event => {
  event.preventDefault();
  const text = promptField.value.trim();
  const analysisPrompt = text === defaultPrompt ? '' : text;
  promptField.value = analysisPrompt || defaultPrompt;
  try {
    await chrome.storage.local.set({fastGPTId:receiver.value, analysisPrompt});
    saved.textContent = receiver.value ? 'Saved' : 'Saved · FastGPT disconnected';
  } catch {
    saved.textContent = 'Could not save settings';
  }
};
